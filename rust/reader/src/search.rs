//! Port of `GET /api/search`: backend/helpers/queryParser.js plus the part of
//! Fuse.js 7.5.0 (c) Kiro Risk, Apache-2.0, that backend/server.js uses: keys
//! title/author/description, threshold 0.4, ignoreLocation. Same matches and
//! same order, because other Rust fuzzy crates rank differently.

use crate::params::{is_js_space, js_trim};
use std::collections::HashMap;

/// Keep in step with SYNONYM_PAIRS in backend/helpers/queryParser.js.
const SYNONYM_PAIRS: [(&str, &str); 8] = [
    ("s1 tk", "s1 teknik komputer"),
    ("it", "teknologi informasi"),
    ("computer", "komputer"),
    ("programming", "pemrograman"),
    ("algorithm", "algoritma"),
    ("network", "jaringan"),
    ("database", "basis data"),
    ("machine learning", "pembelajaran mesin"),
];

const THRESHOLD: f64 = 0.4;
const MAX_PATTERN: usize = 32;
const KEY_WEIGHT: f64 = 1.0 / 3.0;

/// The normalized query, then one variant per synonym found in it.
pub fn query_variants(query: &str) -> Vec<String> {
    let lower = js_trim(query).to_lowercase();
    let base = lower
        .split(is_js_space)
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if base.is_empty() {
        return Vec::new();
    }
    let mut variants = vec![base.clone()];
    for (a, b) in SYNONYM_PAIRS {
        for (from, to) in [(a, b), (b, a)] {
            if let Some(variant) = replace_phrase(&base, from, to)
                && !variants.contains(&variant)
            {
                variants.push(variant);
            }
        }
    }
    variants
}

/// Replace `from` where it stands as whole words (`\b` in JS: ASCII only).
fn replace_phrase(text: &str, from: &str, to: &str) -> Option<String> {
    let word = |b: Option<&u8>| b.is_some_and(|b| b.is_ascii_alphanumeric() || *b == b'_');
    let bytes = text.as_bytes();
    let (mut out, mut copied, mut at) = (String::new(), 0, 0);
    while let Some(found) = text[at..].find(from) {
        let start = at + found;
        let end = start + from.len();
        if !word(start.checked_sub(1).and_then(|i| bytes.get(i))) && !word(bytes.get(end)) {
            out.push_str(&text[copied..start]);
            out.push_str(to);
            copied = end;
            at = end;
        } else {
            at = start + 1; // `from` starts with ASCII, so this is a char boundary
        }
    }
    (copied > 0).then(|| out + &text[copied..])
}

/// One searchable field: lowercase UTF-16 text and its length norm.
struct Field {
    text: Vec<u16>,
    norm: f64,
}

impl Field {
    fn new(value: &str) -> Option<Self> {
        if js_trim(value).is_empty() {
            return None;
        }
        let words = value
            .split(|c| matches!(c, '\t'..='\r' | ' ' | '\u{a0}'))
            .filter(|word| !word.is_empty())
            .count()
            .max(1);
        Some(Self {
            text: value.to_lowercase().encode_utf16().collect(),
            norm: (1000.0 / (words as f64).powf(0.5)).round() / 1000.0,
        })
    }
}

/// Prepared documents; results are positions in the slice given to `new`.
pub struct Index(Vec<[Option<Field>; 3]>);

impl Index {
    pub fn new<'a>(docs: impl Iterator<Item = [Option<&'a str>; 3]>) -> Self {
        Self(
            docs.map(|doc| doc.map(|v| v.and_then(Field::new)))
                .collect(),
        )
    }

    /// Best score per document over all variants, most relevant first.
    pub fn search(&self, variants: &[String]) -> Vec<usize> {
        let mut best: Vec<(usize, f64)> = Vec::new();
        let mut position: HashMap<usize, usize> = HashMap::new();
        for variant in variants {
            for (doc, score) in self.search_one(variant) {
                match position.get(&doc) {
                    Some(&at) => best[at].1 = best[at].1.min(score),
                    None => {
                        position.insert(doc, best.len());
                        best.push((doc, score));
                    }
                }
            }
        }
        best.sort_by(|a, b| a.1.total_cmp(&b.1)); // stable, like JS
        best.into_iter().map(|(doc, _)| doc).collect()
    }

    fn search_one(&self, query: &str) -> Vec<(usize, f64)> {
        let mut matcher = Matcher::new(query);
        let mut found = Vec::new();
        for (doc, fields) in self.0.iter().enumerate() {
            let mut total = None;
            for field in fields.iter().flatten() {
                if let Some(score) = matcher.score(&field.text) {
                    let score = if score == 0.0 { f64::EPSILON } else { score };
                    *total.get_or_insert(1.0) *= score.powf(KEY_WEIGHT * field.norm);
                }
            }
            if let Some(score) = total {
                found.push((doc, score));
            }
        }
        found.sort_by(|a, b| a.1.total_cmp(&b.1)); // ties keep document order
        found
    }
}

struct Chunk {
    pattern: Vec<u16>,
    alphabet: HashMap<u16, i32>,
    start: usize,
}

struct Matcher {
    pattern: Vec<u16>,
    chunks: Vec<Chunk>,
    bits: Vec<i32>,
    last_bits: Vec<i32>,
}

impl Matcher {
    fn new(query: &str) -> Self {
        let pattern: Vec<u16> = query.to_lowercase().encode_utf16().collect();
        let len = pattern.len();
        // Full 32-unit chunks, then one that overlaps back from the end.
        let mut starts: Vec<usize> = (0..len / MAX_PATTERN).map(|i| i * MAX_PATTERN).collect();
        if !len.is_multiple_of(MAX_PATTERN) {
            starts.push(len.saturating_sub(MAX_PATTERN));
        }
        let chunks = starts
            .into_iter()
            .map(|start| {
                let part = pattern[start..len.min(start + MAX_PATTERN)].to_vec();
                let mut alphabet = HashMap::new();
                for (i, unit) in part.iter().enumerate() {
                    *alphabet.entry(*unit).or_insert(0) |= 1 << (part.len() - i - 1);
                }
                Chunk {
                    pattern: part,
                    alphabet,
                    start,
                }
            })
            .collect();
        Self {
            pattern,
            chunks,
            bits: Vec::new(),
            last_bits: Vec::new(),
        }
    }

    fn score(&mut self, text: &[u16]) -> Option<f64> {
        if self.pattern == text {
            return Some(0.0);
        }
        let (mut total, mut matched) = (0.0, false);
        for chunk in &self.chunks {
            let (hit, score) = bitap(text, chunk, &mut self.bits, &mut self.last_bits);
            matched |= hit;
            total += score;
        }
        matched.then(|| total / self.chunks.len() as f64)
    }
}

/// Fuse's bitap search with ignoreLocation: the score is errors / length.
fn bitap(text: &[u16], chunk: &Chunk, bits: &mut Vec<i32>, last: &mut Vec<i32>) -> (bool, f64) {
    let len = chunk.pattern.len();
    let expected = chunk.start.min(text.len());
    let accuracy = |errors: usize| errors as f64 / len as f64;
    let exact = text[expected..]
        .windows(len)
        .any(|window| window == chunk.pattern);
    let mut threshold = if exact { 0.0 } else { THRESHOLD };
    let mut best = None;
    let mut final_score = 1.0;
    let top = 1i32 << (len - 1);
    let mut reach = len + text.len();
    last.clear();

    for errors in 0..len {
        if accuracy(errors) > threshold {
            reach = 0; // Fuse's binary search collapses to zero here
        }
        let mut start = (expected + 1).saturating_sub(reach).max(1);
        let finish = (expected + reach).min(text.len()) + len;
        bits.clear();
        bits.resize(finish + 2, 0);
        bits[finish + 1] = 1i32.wrapping_shl(errors as u32).wrapping_sub(1);
        let mut j = finish;
        while j >= start {
            let here = j - 1;
            let mask = text
                .get(here)
                .and_then(|unit| chunk.alphabet.get(unit))
                .copied()
                .unwrap_or(0);
            let mut value = (bits[j + 1] << 1 | 1) & mask;
            if errors > 0 {
                let next = last.get(j + 1).copied().unwrap_or(0);
                let same = last.get(j).copied().unwrap_or(0);
                value |= (next | same) << 1 | 1 | next;
            }
            bits[j] = value;
            if value & top != 0 {
                final_score = accuracy(errors);
                if final_score <= threshold {
                    threshold = final_score;
                    best = Some(here);
                    if here <= expected {
                        break;
                    }
                    start = (2 * expected).saturating_sub(here).max(1);
                }
            }
            j -= 1;
        }
        if accuracy(errors + 1) > threshold {
            break;
        }
        std::mem::swap(bits, last);
    }
    (best.is_some(), f64::max(0.001, final_score))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn synonyms_go_both_ways_on_whole_words() {
        assert_eq!(query_variants("  Komputer "), ["komputer", "computer"]);
        assert_eq!(
            query_variants("belajar computer"),
            ["belajar computer", "belajar komputer"]
        );
        assert_eq!(query_variants("digital"), ["digital"]);
        assert!(query_variants(" \u{feff} ").is_empty());
    }

    #[test]
    fn ranks_exact_before_fuzzy_and_drops_the_rest() {
        let docs = [
            [Some("Dasar Pemasaran"), None, Some("")],
            [Some("Algoritme"), None, None],
            [Some("Algoritma"), Some("Budi"), None],
        ];
        let index = Index::new(docs.into_iter());
        assert_eq!(index.search(&query_variants("algoritma")), [2, 1]);
        assert!(index.search(&query_variants("zzzzqqqq")).is_empty());
    }
}
