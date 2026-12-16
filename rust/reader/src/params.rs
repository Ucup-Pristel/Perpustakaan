//! Query-string rules of the Express routes: `qs` parsing plus the validation
//! helpers in backend/routes/contents.js. Strings count in UTF-16 units there.

/// What Express sees in `req.query[name]`.
#[derive(Debug, PartialEq)]
pub enum Param {
    Missing,
    Text(String),
    /// Repeated (`a=1&a=2`) or bracketed (`a[]=1`): not a string in Express.
    Other,
}

pub fn is_js_space(c: char) -> bool {
    matches!(c, '\t'..='\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
        | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}

pub fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// `+` is a space; a malformed escape leaves the whole value undecoded.
fn decode(raw: &str) -> String {
    let plain = raw.replace('+', " ");
    let bytes = plain.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = bytes
                .get(i + 1..i + 3)
                .filter(|h| h.iter().all(u8::is_ascii_hexdigit));
            let Some(value) = hex
                .and_then(|h| std::str::from_utf8(h).ok())
                .and_then(|h| u8::from_str_radix(h, 16).ok())
            else {
                return plain;
            };
            out.push(value);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).unwrap_or(plain)
}

pub fn param(query: &str, name: &str) -> Param {
    let mut found = Param::Missing;
    for part in query.split('&').filter(|p| !p.is_empty()) {
        let (key, value) = part.split_once('=').unwrap_or((part, ""));
        let key = decode(key);
        if key == name {
            found = match found {
                Param::Missing => Param::Text(decode(value)),
                _ => Param::Other,
            };
        } else if key
            .strip_prefix(name)
            .is_some_and(|rest| rest.starts_with('[') && rest.contains(']'))
        {
            found = Param::Other;
        }
    }
    found
}

/// `Err` = invalid input (the route answers 400); missing or empty = `None`.
pub fn int_in_range(param: &Param, min: i64, max: i64) -> Result<Option<i64>, ()> {
    let raw = match param {
        Param::Missing => return Ok(None),
        Param::Other => return Err(()),
        Param::Text(raw) if raw.is_empty() => return Ok(None),
        Param::Text(raw) => js_trim(raw),
    };
    if raw.is_empty() || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return Err(());
    }
    // Too many digits for i64 is also out of range.
    match raw.parse::<i64>() {
        Ok(n) if (min..=max).contains(&n) => Ok(Some(n)),
        _ => Err(()),
    }
}

/// `level.split(',').map(Number)`, keeping the integers 1 to 4.
pub fn levels(raw: &str) -> Vec<i32> {
    raw.split(',')
        .filter_map(|part| {
            let part = js_trim(part);
            let n = match part.get(..2) {
                Some("0x" | "0X") => i64::from_str_radix(&part[2..], 16).ok()? as f64,
                Some("0o" | "0O") => i64::from_str_radix(&part[2..], 8).ok()? as f64,
                Some("0b" | "0B") => i64::from_str_radix(&part[2..], 2).ok()? as f64,
                _ => part.parse::<f64>().ok()?,
            };
            [1.0, 2.0, 3.0, 4.0].contains(&n).then_some(n as i32)
        })
        .collect()
}

/// `s.slice(0, max)` in UTF-16 units, never cutting a character in half.
pub fn truncate_utf16(s: &str, max: usize) -> &str {
    let mut units = 0;
    for (i, c) in s.char_indices() {
        units += c.len_utf16();
        if units > max {
            return &s[..i];
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(s: &str) -> Param {
        Param::Text(s.into())
    }

    #[test]
    fn query_values_match_express() {
        assert_eq!(param("q=a+b%20c&x=1", "q"), text("a b c"));
        assert_eq!(param("q=100%", "q"), text("100%"));
        assert_eq!(param("q", "q"), text(""));
        assert_eq!(param("q=1&q=2", "q"), Param::Other);
        assert_eq!(param("q%5B%5D=1", "q"), Param::Other);
        assert_eq!(param("qq=1", "q"), Param::Missing);
    }

    #[test]
    fn integers_are_validated_not_clamped() {
        assert_eq!(int_in_range(&Param::Missing, 1, 100), Ok(None));
        assert_eq!(int_in_range(&text(""), 1, 100), Ok(None));
        assert_eq!(int_in_range(&text(" 007 "), 1, 100), Ok(Some(7)));
        for bad in [
            "0",
            "101",
            "-1",
            "1.5",
            "+1",
            " ",
            "abc",
            "99999999999999999999",
        ] {
            assert_eq!(int_in_range(&text(bad), 1, 100), Err(()), "{bad}");
        }
        assert_eq!(int_in_range(&Param::Other, 1, 100), Err(()));
    }

    #[test]
    fn levels_follow_js_number() {
        assert_eq!(levels("1, 2,9,x,3.5,,0x4,1e0"), [1, 2, 4, 1]);
    }

    #[test]
    fn truncates_by_utf16_units() {
        assert_eq!(truncate_utf16("abc", 2), "ab");
        assert_eq!(truncate_utf16("a😀b", 2), "a");
        assert_eq!(truncate_utf16("a😀b", 3), "a😀");
    }
}
