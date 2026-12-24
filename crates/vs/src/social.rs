//! Captions and hashtags for the posts `publish.rs` schedules.
//!
//! Instagram: the first ~125 characters are all people see before "more", so the hook goes first, then one
//! short payoff, a comment-driving question, a save/share/follow nudge, and a handful of hashtags (Instagram
//! now favours 3-5 over big blocks). YouTube Shorts: a hook title (<=100 chars, `#Shorts` last), a
//! description that repeats the hook, and tags.
//!
//! The writer agent can supply a `social` block in project.json (`hook`, `caption`, `hashtags`, `ytTitle`,
//! `ytDescription`, `ytTags`); everything it leaves out is composed here from the script and the older
//! `caption` field, so videos made before the block existed still get a proper post.

use serde_json::Value;

pub struct Input<'a> {
    pub id: &'a str,
    /// "owner" (own face + cloned voice) or "faceless".
    pub account: &'a str,
    /// Language of the lines written here (question, nudge, follow): "en" or "sw".
    pub lang: &'a str,
    /// Instagram handle without @, for the follow line.
    pub handle: &'a str,
    /// What following promises, e.g. "the magic hiding in your everyday tech".
    pub promise: &'a str,
    pub topic: Option<&'a str>,
    pub hook: Option<&'a str>,
    pub title: Option<&'a str>,
    pub template: Option<&'a str>,
    pub says: Vec<String>,
    /// The older single `caption` field of project.json (may contain hashtags and a question).
    pub caption: Option<&'a str>,
    pub social: Option<&'a Value>,
    pub credits: &'a str,
    pub short: bool,
    pub max_tags: usize,
    pub brand_tags: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct Composed {
    pub instagram: String,
    pub yt_title: String,
    pub yt_description: String,
    pub yt_tags: Vec<String>,
    pub hashtags: Vec<String>,
}

pub fn compose(i: &Input) -> Composed {
    let soc = |k: &str| i.social.and_then(|s| s[k].as_str()).map(str::trim).filter(|s| !s.is_empty());
    let agent_text = i.caption.map(plain_text).filter(|t| !t.is_empty());
    let social_caption = soc("caption").map(plain_text);

    // ---- hook
    let hook_src = soc("hook")
        .map(String::from)
        .or_else(|| i.hook.map(|h| h.trim().to_string()).filter(|h| !h.is_empty()))
        .or_else(|| agent_text.as_deref().map(first_sentence))
        .or_else(|| i.says.first().cloned())
        .or_else(|| i.title.map(String::from))
        .unwrap_or_default();
    let hook = trim_to(&end_punct(&hook_src), 125);

    // ---- body
    let body = match (&social_caption, &agent_text) {
        (Some(c), _) => c.clone(),
        (None, Some(t)) => t.clone(),
        _ => i.says.iter().skip(1).take(2).map(|s| end_punct(s)).collect::<Vec<_>>().join(" "),
    };
    let body = strip_prefix_ci(&body, &hook_src);
    let body = body.trim().to_string();
    let body = if norm(&body) == norm(&hook) { String::new() } else { trim_to(&body, 400) };

    // ---- engagement lines
    let kind = kind_of(i);
    let sw = i.lang == "sw";
    let has_cta = {
        let b = format!("{hook} {body}").to_lowercase();
        b.contains('?') || b.contains("comment") || b.contains("below") || b.contains("tag a") || b.contains("tag the") || b.contains("maoni")
    };
    let question = if has_cta { None } else { Some(pick(&if sw { questions_sw(kind) } else { questions(i.account, kind) }, i.id)) };
    let handle = i.handle.trim_start_matches('@');
    let (nudge, follow) = if sw {
        ("💾 Save uitazame tena  ·  📤 Mtumie rafiki asiyejua hii".to_string(), format!("➕ Nifollow @{handle} upate {}", i.promise))
    } else {
        ("💾 Save this for later  ·  📤 Send it to someone who'd love it".to_string(), format!("➕ Follow @{handle} for {}", i.promise))
    };

    // ---- hashtags
    let tags = hashtags(i, kind);
    let tag_line = tags.join(" ");

    let mut ig = vec![hook.clone()];
    if !body.is_empty() {
        ig.push(body.clone());
    }
    if let Some(q) = &question {
        ig.push(q.clone());
    }
    ig.push(format!("{nudge}\n{follow}"));
    ig.push(tag_line.clone());
    let mut instagram = ig.join("\n\n");
    if !i.credits.trim().is_empty() {
        instagram.push_str(&format!("\n\nCredits:\n{}", i.credits.trim()));
    }

    // ---- YouTube
    let shorts = if i.short { " #Shorts" } else { "" };
    let title_src = soc("ytTitle").map(String::from).unwrap_or_else(|| hook_src.clone());
    let title_src = end_punct_soft(&title_src);
    let room = 100 - shorts.len();
    let yt_title = format!("{}{}", trim_to(&title_src, room.min(95)), shorts);

    let yt_desc_body = soc("ytDescription").map(plain_text).unwrap_or_else(|| {
        let mut parts = vec![hook.clone()];
        if !body.is_empty() {
            parts.push(body.clone());
        }
        parts.join("\n\n")
    });
    let subscribe = if sw { "🔔 Subscribe upate zaidi, na niambie kwenye maoni nisimulie nini tena." } else { "🔔 Subscribe for more, and tell me in the comments what to cover next." };
    let mut yt_desc = format!("{yt_desc_body}\n\n{subscribe}\n\n{tag_line}{shorts}");
    if !i.credits.trim().is_empty() {
        yt_desc.push_str(&format!("\n\nCredits:\n{}", i.credits.trim()));
    }
    let mut yt_tags: Vec<String> = Vec::new();
    if let Some(a) = i.social.and_then(|s| s["ytTags"].as_array()) {
        yt_tags.extend(a.iter().filter_map(|v| v.as_str()).map(|t| t.trim().trim_start_matches('#').to_string()));
    }
    yt_tags.extend(tags.iter().map(|t| t.trim_start_matches('#').to_string()));
    if i.short {
        yt_tags.push("shorts".into());
    }
    let mut seen = Vec::<String>::new();
    let mut total = 0;
    yt_tags.retain(|t| {
        let k = t.to_lowercase();
        let cost = t.len() + if t.contains(' ') { 2 } else { 0 };
        if t.is_empty() || seen.contains(&k) || total + cost > 450 {
            return false;
        }
        seen.push(k);
        total += cost;
        true
    });

    Composed { instagram, yt_title, yt_description: yt_desc, yt_tags, hashtags: tags }
}

// ---------------------------------------------------------------- text helpers

fn kind_of(i: &Input) -> &'static str {
    let t = format!("{} {} {} {} {}", i.id, i.title.unwrap_or(""), i.topic.unwrap_or(""), i.template.unwrap_or(""), i.hook.unwrap_or("")).to_lowercase();
    if t.contains("would you rather") || t.contains("would-you-rather") || t.contains("wyr") {
        "wyr"
    } else if t.contains("quiz") || t.contains("trivia") {
        "quiz"
    } else if t.contains("joke") || t.contains("pun") {
        "jokes"
    } else if t.contains("documentary") || t.contains("flood") || t.contains("history") || t.contains("historia") {
        "history"
    } else if t.contains("top ") || t.contains("top-") || t.contains("toplist") {
        "list"
    } else if t.contains("story") {
        "story"
    } else if t.contains("fact") || t.contains("did you know") {
        "facts"
    } else {
        "general"
    }
}

fn questions(account: &str, kind: &str) -> Vec<String> {
    let v: &[&str] = match (account, kind) {
        (_, "quiz") => &["🧠 Comment your answer before the reveal 👇", "🧠 Think you got it? Drop your answer below 👇"],
        (_, "wyr") => &["🤔 A or B? Tell me why in the comments 👇", "🤔 Pick one and defend it below 👇"],
        (_, "jokes") => &["😂 Tag the friend who needs this one 👇", "😂 Got a better one? Drop it below 👇"],
        (_, "facts") => &["🤯 Did you already know this? Tell me below 👇", "🤯 Which fact surprised you most? 👇"],
        (_, "history") => &["📜 Did you ever hear this story? Tell me below 👇", "📜 What should I uncover next? Comment below 👇"],
        (_, "list") => &["🏆 What would your number one be? Comment below 👇", "🏆 Did I miss your favourite? Tell me below 👇"],
        (_, "story") => &["💬 What would you have done? Tell me below 👇", "💬 How do you think it ends? Comment below 👇"],
        ("owner", _) => &["💡 Which part surprised you most? Tell me below 👇", "💡 Did you know this already? Comment below 👇", "💡 What everyday tech should I explain next? 👇"],
        _ => &["💬 What do you think? Tell me in the comments 👇", "💬 Agree or disagree? Comment below 👇"],
    };
    v.iter().map(|s| s.to_string()).collect()
}

fn questions_sw(kind: &str) -> Vec<String> {
    let v: &[&str] = match kind {
        "quiz" => &["🧠 Andika jibu lako kwenye maoni kabla halijafichuliwa 👇", "🧠 Umepata ngapi? Niambie kwenye maoni 👇"],
        "history" => &["📜 Uliwahi kusimuliwa hii? Niambie kwenye maoni 👇", "📜 Nisimulie historia gani tena? Andika hapa chini 👇"],
        _ => &["💬 Wewe unaamini nini? Niambie kwenye maoni 👇", "💬 Ulikuwa unajua hili? Andika hapa chini 👇"],
    };
    v.iter().map(|s| s.to_string()).collect()
}

fn pick(v: &[String], seed: &str) -> String {
    let mut h: u32 = 2166136261;
    for b in seed.bytes() {
        h = (h ^ b as u32).wrapping_mul(16777619);
    }
    v[h as usize % v.len()].clone()
}

/// Text without hashtags, whitespace collapsed.
pub fn plain_text(s: &str) -> String {
    let words: Vec<&str> = s.split_whitespace().filter(|w| !(w.starts_with('#') && w.len() > 1)).collect();
    words.join(" ").trim().to_string()
}

fn first_sentence(s: &str) -> String {
    for (i, c) in s.char_indices() {
        if matches!(c, '.' | '!' | '?') && s[i + c.len_utf8()..].chars().next().is_none_or(|n| n.is_whitespace()) && i > 12 {
            return s[..i + c.len_utf8()].trim().to_string();
        }
    }
    s.trim().to_string()
}

fn end_punct(s: &str) -> String {
    let s = s.trim();
    if s.is_empty() || s.ends_with(['.', '!', '?', '…', ':']) || s.ends_with(|c: char| !c.is_alphanumeric()) {
        s.to_string()
    } else {
        format!("{s}.")
    }
}

/// YouTube titles read better without a closing full stop.
fn end_punct_soft(s: &str) -> String {
    s.trim().trim_end_matches('.').to_string()
}

fn norm(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()
}

fn strip_prefix_ci(body: &str, hook: &str) -> String {
    let (b, h) = (body.trim(), hook.trim().trim_end_matches(['.', '!', '?']));
    if !h.is_empty() && b.to_lowercase().starts_with(&h.to_lowercase()) {
        b[h.len()..].trim_start_matches(['.', '!', '?', ' ']).to_string()
    } else {
        b.to_string()
    }
}

pub fn trim_to(s: &str, n: usize) -> String {
    let s = s.trim();
    if s.chars().count() <= n {
        return s.to_string();
    }
    let cut: String = s.chars().take(n.saturating_sub(1)).collect();
    let cut = match cut.rfind(' ') {
        Some(p) if p > n / 2 => cut[..p].to_string(),
        _ => cut,
    };
    format!("{}…", cut.trim_end_matches([',', ';', ':', ' ', '.']))
}

// ---------------------------------------------------------------- hashtags

fn clean_tag(t: &str) -> Option<String> {
    let w: String = t.trim().trim_start_matches('#').chars().filter(|c| c.is_alphanumeric() || *c == '_').collect();
    if w.len() < 3 || w.len() > 30 || w.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some(format!("#{w}"))
}

/// Keyword -> tags: topic-specific first, then format, then broad reach tags.
const BANK: &[(&[&str], &[&str])] = &[
    (&["gps", "satellite"], &["#gps", "#satellites", "#space"]),
    (&["cable", "internet", "wifi", "5g", "network"], &["#internet", "#networking", "#technology"]),
    (&["ai ", "artificial", "chatgpt", "neural", "robot"], &["#ai", "#artificialintelligence", "#machinelearning"]),
    (&["phone", "iphone", "android", "smartphone", "face id"], &["#smartphone", "#techtips", "#gadgets"]),
    (&["cloud", "storage", "server", "data"], &["#cloudcomputing", "#datastorage", "#technology"]),
    (&["bug", "moth", "hopper", "computer", "apollo", "mainframe"], &["#computerscience", "#techhistory", "#computers"]),
    (&["code", "program", "python", "javascript", "rust", "hash"], &["#coding", "#programming", "#learntocode"]),
    (&["space", "moon", "planet", "nasa", "orbit"], &["#space", "#nasa", "#astronomy"]),
    (&["octopus", "animal", "ocean", "shark", "bird", "cat", "dog"], &["#animals", "#wildlife", "#nature"]),
    (&["food", "pizza", "burger", "eat", "cook"], &["#foodie", "#food", "#foodlovers"]),
    (&["superpower"], &["#superpowers", "#wouldyourather", "#imagine"]),
    (&["molasses", "flood", "disaster", "history", "war"], &["#history", "#historyfacts", "#documentary"]),
    (&["money", "cash", "rich", "invest"], &["#money", "#finance", "#mindset"]),
];

fn kind_tags(kind: &str) -> &'static [&'static str] {
    match kind {
        "quiz" => &["#quiz", "#triviatime", "#testyourknowledge"],
        "wyr" => &["#wouldyourather", "#thisorthat", "#choosewisely"],
        "jokes" => &["#jokes", "#dadjokes", "#funny"],
        "facts" => &["#didyouknow", "#funfacts", "#mindblown"],
        "history" => &["#history", "#historyfacts", "#storytime"],
        "list" => &["#top5", "#toplist", "#ranking"],
        "story" => &["#storytime", "#shortstory", "#story"],
        _ => &[],
    }
}

fn broad(account: &str) -> &'static [&'static str] {
    if account == "owner" {
        &["#tech", "#technology", "#techfacts", "#stem", "#learnontiktok"]
    } else {
        &["#fyp", "#viral", "#explore", "#reels", "#trending"]
    }
}

fn hashtags(i: &Input, kind: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let add = |t: &str, out: &mut Vec<String>| {
        if let Some(t) = clean_tag(t) {
            if !out.iter().any(|o| o.eq_ignore_ascii_case(&t)) {
                out.push(t);
            }
        }
    };
    // 1. the writer's own tags (topic-specific, usually the best ones)
    if let Some(a) = i.social.and_then(|s| s["hashtags"].as_array()) {
        for t in a.iter().filter_map(|v| v.as_str()) {
            add(t, &mut out);
        }
    }
    if let Some(c) = i.caption {
        for w in c.split_whitespace().filter(|w| w.starts_with('#')) {
            add(w.trim_end_matches(|c: char| !c.is_alphanumeric() && c != '_'), &mut out);
        }
    }
    // 2. brand tag (owner account), 3. keyword + format banks, 4. broad reach
    let hay = format!(" {} {} {} {} ", i.id.replace('-', " "), i.title.unwrap_or(""), i.topic.unwrap_or(""), i.says.join(" ")).to_lowercase();
    let mut cands: Vec<&str> = Vec::new();
    if i.lang == "sw" {
        cands.extend(["#historia", "#tanzania", "#simulizi", "#bongo", "#afrika"]);
    }
    let kt = kind_tags(kind);
    cands.extend(kt.iter().take(2)); // the format's own tags first: they are what that audience searches
    for (keys, tags) in BANK {
        if keys.iter().any(|k| hay.contains(k)) {
            cands.extend(tags.iter().take(2));
        }
    }
    cands.extend(kt.iter().skip(2));
    cands.extend(broad(i.account));
    let max = i.max_tags.max(1);
    // keep room for the brand tag(s) even when the writer sent a full set
    let brand: Vec<String> = i.brand_tags.clone();
    let room = max.saturating_sub(brand.len().min(1));
    out.truncate(room);
    for t in cands {
        if out.len() >= room {
            break;
        }
        add(t, &mut out);
    }
    for b in brand.iter().take(1) {
        if out.len() >= max {
            out.pop();
        }
        add(b, &mut out);
    }
    out.truncate(max);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn base<'a>(social: Option<&'a Value>) -> Input<'a> {
        Input {
            id: "tech-11281930-the-first-computer-bug",
            account: "owner",
            lang: "en",
            handle: "_festomanolo",
            promise: "the magic hiding in your everyday tech",
            topic: Some("The first computer bug"),
            hook: Some("The first computer bug had wings"),
            title: Some("The First Computer Bug"),
            template: None,
            says: vec!["The first computer bug had wings.".into(), "In nineteen forty-seven a real moth jammed a relay.".into(), "Grace Hopper taped it into the logbook.".into()],
            caption: Some("The first computer bug was an actual moth taped into a logbook in 1947. #techhistory #computerscience #gracehopper #everydaytech #stem"),
            social,
            credits: "",
            short: true,
            max_tags: 5,
            brand_tags: vec!["#EverydayTechMagic".into()],
        }
    }

    #[test]
    fn instagram_has_hook_question_follow_and_five_tags() {
        let c = compose(&base(None));
        assert!(c.instagram.starts_with("The first computer bug had wings."));
        assert!(c.instagram.contains("Follow @_festomanolo"));
        assert!(c.instagram.contains('?'), "needs a comment question");
        assert_eq!(c.hashtags.len(), 5);
        assert!(c.hashtags.contains(&"#EverydayTechMagic".to_string()));
        assert!(c.hashtags[0].eq_ignore_ascii_case("#techhistory"));
    }

    #[test]
    fn youtube_title_fits_and_ends_in_shorts() {
        let c = compose(&base(None));
        assert!(c.yt_title.len() <= 100, "{}", c.yt_title);
        assert!(c.yt_title.ends_with("#Shorts"));
        assert!(c.yt_description.contains("#Shorts"));
        assert!(c.yt_tags.iter().any(|t| t == "shorts"));
    }

    #[test]
    fn writer_social_block_wins() {
        let s = json!({ "hook": "A moth broke the first computer.", "caption": "Nobody saw it coming. Would you have found it? #moth", "hashtags": ["#grace hopper", "x"], "ytTitle": "The moth that named every bug" });
        let c = compose(&base(Some(&s)));
        assert!(c.instagram.starts_with("A moth broke the first computer."));
        assert!(c.instagram.contains("Would you have found it?"));
        assert!(c.yt_title.starts_with("The moth that named every bug"));
        // the writer's caption already asks a question: no second one is bolted on
        assert_eq!(c.instagram.matches("👇").count(), 0);
    }

    #[test]
    fn long_hooks_are_cut_on_a_word() {
        let long = "word ".repeat(60);
        let t = trim_to(&long, 125);
        assert!(t.chars().count() <= 125 && t.ends_with('…'));
    }

    #[test]
    fn swahili_account_gets_swahili_lines() {
        let mut i = base(None);
        (i.account, i.lang, i.handle, i.promise) = ("street", "sw", "street_test", "historia usiyoijua");
        (i.id, i.title, i.topic, i.caption) = ("street-01012030-fuvu", None, None, None);
        i.hook = Some("Fuvu la mtu mmoja liliandikwa kwenye mkataba wa dunia");
        i.says = vec!["Fuvu la mtu mmoja.".into(), "Alikuwa Mtanzania.".into()];
        i.brand_tags = vec![];
        let c = compose(&i);
        assert!(c.instagram.contains("Nifollow @street_test upate historia usiyoijua"), "{}", c.instagram);
        assert!(!c.instagram.contains("Follow @") && !c.instagram.contains("Save this") && !c.instagram.contains("Tell me"));
        assert!(c.hashtags.iter().any(|t| t == "#historia") && c.hashtags.len() <= 5);
    }

    #[test]
    fn faceless_gets_format_question_and_credits() {
        let mut i = base(None);
        i.account = "faceless";
        i.handle = "florah_vista";
        i.promise = "a new one every day";
        i.id = "mix-11291200-would-you-rather-food";
        i.title = Some("Would you rather");
        i.caption = None;
        i.hook = Some("Would you rather never eat pizza again or never eat burgers again");
        i.brand_tags = vec![];
        i.credits = "Photo by A, CC BY 4.0";
        let c = compose(&i);
        assert!(c.instagram.contains("A or B?") || c.instagram.contains("Pick one"));
        assert!(c.instagram.contains("Credits:"));
        assert!(c.hashtags.iter().any(|t| t == "#wouldyourather"));
        assert!(c.hashtags.len() <= 5);
    }
}
