import json
import base64
import re
from datetime import datetime
from io import BytesIO

import streamlit as st
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
import pytesseract
import requests
from streamlit_autorefresh import st_autorefresh
import unicodedata

st.set_page_config(page_title="NBA LIVE Tracker", page_icon="🏀", layout="centered")

st.markdown("""
<style>
.stApp {background:radial-gradient(circle at 15% 0%,#321548 0,#160d20 38%,#09060e 100%);color:#f7f0ff}
.block-container {max-width:900px;padding-top:2rem;padding-bottom:3rem}
[data-testid="stMetric"] {background:#100819;border:1px solid #48265f;padding:14px;border-radius:14px}
[data-testid="stMetricLabel"] {color:#b9a7ca}
[data-testid="stMetricValue"] {color:#f7f0ff}
div[data-testid="stForm"] {background:#1b1028;border:1px solid #48265f;border-radius:16px;padding:16px}
.stButton>button,.stDownloadButton>button {background:#a85be8;color:#100819;border:0;border-radius:10px;font-weight:700}
.stButton>button:hover,.stDownloadButton>button:hover {background:#c58aff;color:#100819;border:0}
/* Two-column cards must fit inside the picks section on mobile. */
[class*="st-key-picks_section"] {
  display:block!important;
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  box-sizing:border-box!important;
  overflow:hidden!important;
}
[class*="st-key-picks_section"] [data-testid="stExpander"],
[class*="st-key-picks_section"] [data-testid="stExpander"] details,
[class*="st-key-picks_section"] [data-testid="stExpander"] details > div {
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  box-sizing:border-box!important;
}
[class*="st-key-pick_row_"] {
  display:block!important;
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  overflow:hidden!important;
  box-sizing:border-box!important;
}
[class*="st-key-pick_row_"] [data-testid="stHorizontalBlock"] {
  display:grid!important;
  grid-template-columns:repeat(2,minmax(0,1fr))!important;
  grid-auto-flow:row!important;
  gap:8px!important;
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  box-sizing:border-box!important;
}
[class*="st-key-pick_row_"] [data-testid="column"] {
  display:block!important;
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  flex:none!important;
  box-sizing:border-box!important;
  overflow:hidden!important;
}
[class*="st-key-pick_row_"] [data-testid="stVerticalBlock"] {
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  box-sizing:border-box!important;
}
[class*="st-key-pick_row_"] [data-testid="stMarkdown"],
[class*="st-key-pick_row_"] [data-testid="stCaptionContainer"] {
  min-width:0!important;
  overflow-wrap:anywhere!important;
  word-break:break-word!important;
}
div[data-baseweb="input"] input,div[data-baseweb="select"]>div,textarea {background:#100819!important;color:#f7f0ff!important}

div[data-testid="stExpander"] {background:rgba(22,10,32,.55);border:1px solid #48265f;border-radius:14px}
[class*="st-key-picks_section"] {
  width:100%!important;
  min-width:100%!important;
  max-width:100%!important;
  box-sizing:border-box!important;
}
[class*="st-key-picks_section"] [data-testid="stVerticalBlock"] {
  width:100%!important;
  min-width:0!important;
}
[class*="st-key-picks_section"] div[data-testid="stExpander"] {
  width:100%!important;
  min-width:100%!important;
  max-width:100%!important;
  box-sizing:border-box!important;
  border:2px solid #a85be8!important;
  border-radius:18px!important;
  box-shadow:0 0 0 1px rgba(168,91,232,.16),0 8px 24px rgba(0,0,0,.22)!important;
  padding:4px!important;
}
[class*="st-key-picks_section"] div[data-testid="stExpander"] details summary {
  padding:10px 8px!important;
}
div[data-testid="stExpander"] details summary {font-weight:800;color:#ead8ff}
hr {border-color:#48265f}
</style>
""", unsafe_allow_html=True)

MARKETS = ["PTS","REB","AST","PRA","PR","PA","3PM","FGA","STL","BLK"]
if "picks" not in st.session_state:
    st.session_state.picks = []
if "coupons" not in st.session_state:
    st.session_state.coupons = ["Kupon 1"]
if "active_coupon" not in st.session_state:
    st.session_state.active_coupon = "Kupon 1"

GITHUB_OWNER = "Matlok00"
GITHUB_REPO = "NBA-LIVE-Tracker."
GITHUB_DATA_PATH = "data/live_data.json"

def github_headers():
    token = st.secrets.get("GITHUB_TOKEN", "")
    if not token:
        return None
    return {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}

def persist_data():
    headers = github_headers()
    if not headers:
        return False, "Brak GITHUB_TOKEN w Streamlit Secrets."
    url = f"https://api.github.com/repos/{GITHUB_OWNER}/{GITHUB_REPO}/contents/{GITHUB_DATA_PATH}"
    payload = {"picks": st.session_state.picks, "coupons": st.session_state.coupons, "active_coupon": st.session_state.active_coupon}
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")).decode("ascii")
    existing = requests.get(url, headers=headers, timeout=15)
    body = {"message": "Save NBA LIVE Tracker data", "content": encoded, "branch": "main"}
    if existing.status_code == 200:
        body["sha"] = existing.json()["sha"]
    elif existing.status_code != 404:
        return False, f"GitHub odrzucił odczyt danych: {existing.status_code}"
    saved = requests.put(url, headers=headers, json=body, timeout=20)
    if saved.status_code not in (200, 201):
        return False, f"GitHub odrzucił zapis danych: {saved.status_code} — {saved.text[:250]}"
    return True, "Zapisano"

def load_persistent_data():
    headers = github_headers()
    if not headers:
        return False, "Brak GITHUB_TOKEN w Streamlit Secrets."
    url = f"https://api.github.com/repos/{GITHUB_OWNER}/{GITHUB_REPO}/contents/{GITHUB_DATA_PATH}"
    response = requests.get(url, headers=headers, timeout=15)
    if response.status_code == 404:
        return True, "Brak wcześniejszego zapisu — zaczynamy nowy kupon."
    if response.status_code != 200:
        return False, f"Nie udało się pobrać danych z GitHub: {response.status_code}"
    try:
        saved = json.loads(base64.b64decode(response.json()["content"]).decode("utf-8"))
        st.session_state.picks = saved.get("picks", [])
        st.session_state.coupons = saved.get("coupons", ["Kupon 1"]) or ["Kupon 1"]
        st.session_state.active_coupon = saved.get("active_coupon", st.session_state.coupons[0])
        if st.session_state.active_coupon not in st.session_state.coupons:
            st.session_state.active_coupon = st.session_state.coupons[0]
        st.session_state.coupon_selector = st.session_state.active_coupon
        return True, "Wczytano zapisane kupony."
    except Exception as exc:
        return False, f"Nie udało się odczytać zapisu: {exc}"

if "persistent_loaded" not in st.session_state:
    _, persistence_message = load_persistent_data()
    st.session_state.persistent_loaded = True
    st.session_state.persistence_message = persistence_message

def normalize_player_name(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]", "", value.lower())

def stat_number(value):
    if value is None:
        return None
    match = re.search(r"-?\d+(?:\.\d+)?", str(value))
    return float(match.group(0)) if match else None

def parse_boxscore_player_stats(summary):
    output = []
    box = summary.get("boxscore", {})
    for team_group in box.get("players", []) or []:
        team = team_group.get("team", {}) or {}
        for stat_group in team_group.get("statistics", []) or []:
            names = stat_group.get("names", []) or []
            for athlete in stat_group.get("athletes", []) or []:
                athlete_info = athlete.get("athlete", {}) or {}
                values = athlete.get("stats", []) or []
                raw = {str(k).strip().upper(): v for k, v in zip(names, values)}

                def get_stat(*keys):
                    for key in keys:
                        value = raw.get(key.upper())
                        if value is not None and str(value).strip() not in ("", "-", "--"):
                            return stat_number(value)
                    return None

                def made_attempted(*keys):
                    for key in keys:
                        value = raw.get(key.upper())
                        if value is None:
                            continue
                        parts = re.findall(r"\d+", str(value))
                        if len(parts) >= 2:
                            return float(parts[0]), float(parts[1])
                    return None, None

                fg_made, fg_attempted = made_attempted("FG", "FIELD GOALS")
                three_made, _ = made_attempted("3PT", "3P", "THREE POINTERS")
                if three_made is None:
                    three_made = get_stat("3PM", "THREES MADE")

                pts = get_stat("PTS", "POINTS")
                reb = get_stat("REB", "REBOUNDS", "TOT")
                ast = get_stat("AST", "ASSISTS")
                stats = {
                    "PTS": pts,
                    "REB": reb,
                    "AST": ast,
                    "3PM": three_made,
                    "FGA": fg_attempted if fg_attempted is not None else get_stat("FGA", "FIELD GOAL ATTEMPTS"),
                    "STL": get_stat("STL", "ST", "STEALS"),
                    "BLK": get_stat("BLK", "BS", "BLOCKS"),
                }
                # Nie odrzucaj zawodnika tylko dlatego, że ma jeszcze 0 punktów.
                if all(value is None for value in stats.values()):
                    continue
                stats["PRA"] = (pts or 0) + (reb or 0) + (ast or 0) if any(v is not None for v in (pts, reb, ast)) else None
                stats["PR"] = (pts or 0) + (reb or 0) if pts is not None or reb is not None else None
                stats["PA"] = (pts or 0) + (ast or 0) if pts is not None or ast is not None else None
                output.append({
                    "name": athlete_info.get("displayName") or athlete_info.get("fullName") or athlete.get("displayName") or "",
                    "team": team.get("abbreviation") or team.get("shortDisplayName") or "",
                    "stats": stats,
                })
    return output

@st.cache_data(ttl=8, show_spinner=False)
def fetch_live_nba_stats():
    base = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
    headers = {"User-Agent": "Mozilla/5.0"}
    try:
        board_response = requests.get(f"{base}/scoreboard", headers=headers, timeout=8)
        board_response.raise_for_status()
        events = board_response.json().get("events", []) or []
    except Exception as exc:
        return {}, f"Nie można pobrać terminarza LIVE: {exc}"

    live_players = {}
    errors = []
    for event in events:
        status = event.get("status", {}).get("type", {}) or {}
        state = status.get("state", "")
        completed = bool(status.get("completed", False))
        if state != "in" and not completed:
            continue
        period = status.get("period")
        display_clock = status.get("displayClock") or ""
        detail = status.get("detail") or status.get("shortDetail") or ""
        if completed:
            game_clock_label = "KONIEC"
        elif detail and any(word in detail.lower() for word in ("half", "przer")):
            game_clock_label = "PRZERWA"
        elif period:
            period_number = int(period)
            period_label = f"Q{period_number}" if period_number <= 4 else (f"OT{period_number - 4}" if period_number > 5 else "OT")
            game_clock_label = f"{period_label} · {display_clock or '—'}"
        else:
            game_clock_label = detail or "LIVE"
        competitors = event.get("competitions", [{}])[0].get("competitors", [])
        home = next((c.get("team", {}).get("abbreviation", "") for c in competitors if c.get("homeAway") == "home"), "")
        away = next((c.get("team", {}).get("abbreviation", "") for c in competitors if c.get("homeAway") == "away"), "")
        try:
            response = requests.get(f"{base}/summary", params={"event": event.get("id")}, headers=headers, timeout=8)
            response.raise_for_status()
            players = parse_boxscore_player_stats(response.json())
            for player in players:
                key = normalize_player_name(player["name"])
                if key:
                    live_players.setdefault(key, []).append({
                        **player,
                        "opponent": away if player["team"] == home else home,
                        "game_state": "final" if completed else "live",
                        "game_clock": game_clock_label,
                        "event_id": event.get("id"),
                    })
        except Exception as exc:
            errors.append(f"{event.get('name', 'mecz')}: {exc}")
    return live_players, ("; ".join(errors) if errors else None)

def update_picks_from_live():
    if not st.session_state.picks:
        return 0, None
    live_players, error = fetch_live_nba_stats()
    changed = 0
    completed_changed = False
    for pick in st.session_state.picks:
        candidates = live_players.get(normalize_player_name(pick.get("player")), [])
        if pick.get("team"):
            team_code = str(pick["team"]).strip().upper()
            team_matches = [p for p in candidates if p["team"].upper() == team_code]
            if team_matches:
                candidates = team_matches
        if len(candidates) != 1:
            continue
        player_data = candidates[0]
        value = player_data["stats"].get(pick.get("market"))
        if value is None:
            continue
        old_value = pick.get("current")
        old_state = pick.get("state")
        pick["current"] = float(value)
        pick["team"] = pick.get("team") or player_data["team"]
        pick["opp"] = pick.get("opp") or player_data["opponent"]
        pick["live_source"] = "ESPN"
        pick["live_status"] = player_data["game_state"]
        pick["game_clock"] = player_data.get("game_clock", "LIVE")
        pick["live_updated"] = datetime.now().strftime("%H:%M:%S")
        if player_data["game_state"] == "final":
            pick["state"] = "hit" if value >= float(pick["line"]) else "miss"
            if old_state != pick["state"] or old_value != float(value):
                completed_changed = True
        if old_value != float(value) or old_state != pick.get("state"):
            changed += 1
    if completed_changed and github_headers():
        persist_data()
    return changed, error

# Wymusza ponowne pobranie danych co 10 sekund; cache API ma krótsze TTL.
st_autorefresh(interval=10_000, key="nba_live_auto_refresh")
live_updated_count, live_fetch_error = update_picks_from_live()

def combined_odds(picks):
    if not picks or any(not p.get("odds") for p in picks):
        return "—"
    result = 1.0
    for p in picks:
        result *= float(p["odds"])
    return f"{result:.2f}"

def pace_assessment(p):
    current = p.get("current")
    line = float(p.get("line") or 0)
    final_game = p.get("live_status") == "final"
    if current is None or line <= 0:
        return "OCZEKUJE NA LIVE", "#b56cff", 0.0
    current = float(current)
    progress = min(100.0, max(0.0, current / line * 100.0))

    if final_game:
        if current >= line:
            return "TRAFIONY", "#39d98a", 100.0
        return "NIETRAFIONY", "#ff5c6c", progress
    if current >= line:
        return "LINIA ZROBIONA", "#39d98a", 100.0

    # Estimate expected statistical progress from elapsed regulation time.
    # This is a pacing indicator, not a prediction of the final result.
    clock = str(p.get("game_clock") or "")
    match = re.search(r"(Q[1-4]|OT[0-9]*|OT)\s*[·-]\s*(\d{1,2}):(\d{2})", clock, re.I)
    if not match:
        if "PRZERWA" in clock.upper():
            elapsed = 0.5
        else:
            # Without a trustworthy game clock, don't pretend that the prop is simply "in progress".
            if current == 0:
                return "BRAK POSTĘPU", "#ffbd4a", progress
            return "TEMPO NIEZNANE", "#ffbd4a", progress
    else:
        period_label = match.group(1).upper()
        remaining = int(match.group(2)) * 60 + int(match.group(3))
        if period_label.startswith("OT"):
            return ("DOBRE TEMPO" if progress >= 75 else "NA GRANICY" if progress >= 40 else "SŁABE TEMPO",
                    "#39d98a" if progress >= 75 else "#ffbd4a" if progress >= 40 else "#ff5c6c", progress)
        quarter = int(period_label[1])
        elapsed_seconds = (quarter - 1) * 720 + (720 - remaining)
        elapsed = min(1.0, max(0.0, elapsed_seconds / 2880.0))

    expected = line * max(elapsed, 0.03)
    ratio = current / expected if expected > 0 else 0
    if ratio >= 1.0:
        return "DOBRE TEMPO", "#39d98a", progress
    # In the opening minutes a low count is not enough evidence to call a prop cold.
    if elapsed < 0.25:
        return "NA RAZIE ZA WCZEŚNIE", "#ffbd4a", progress
    if ratio >= 0.70:
        return "NA GRANICY", "#ffbd4a", progress
    return "SŁABE TEMPO", "#ff5c6c", progress


def render_pick_card(pick, index):
    current = pick.get("current")
    line_value = float(pick["line"])
    status, color, pct = pace_assessment(pick)
    with st.container(border=True):
        st.markdown(f"**{pick['player']}**")
        st.caption(f"{pick.get('team') or '—'} vs {pick.get('opp') or '—'}")
        clock_label = pick.get("game_clock") or ("KONIEC" if pick.get("live_status") == "final" else "OCZEKUJE NA LIVE")
        st.markdown(f"<span style='color:#d7a8ff;font-weight:800'>⏱ {clock_label}</span>", unsafe_allow_html=True)
        st.markdown(f"**{pick['market']} · linia {line_value:g}**")

        live_value = f"{float(current):g}" if current is not None else "—"
        st.markdown(
            f"<div style='display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;margin:5px 0 2px'>"
            f"<span style='font-size:27px;font-weight:900;color:#fff'>{live_value}</span>"
            f"<span style='font-size:14px;color:#b9a7ca'>/ {line_value:g}</span>"
            f"<span style='font-size:11px;color:#b9a7ca;margin-left:auto'>WYNIK LIVE</span></div>",
            unsafe_allow_html=True
        )
        st.markdown(f"<span style='color:{color};font-weight:800'>● {status}</span>", unsafe_allow_html=True)
        st.markdown(
            f'<div style="height:9px;background:#281936;border-radius:20px;overflow:hidden;margin:7px 0 12px">'
            f'<div style="height:9px;width:{pct:.1f}%;background:{color};border-radius:20px"></div></div>',
            unsafe_allow_html=True
        )
        if pick.get("odds"):
            st.caption(f"Kurs {float(pick['odds']):.2f}")

        with st.popover("✏️ Edytuj typ", use_container_width=True):
            with st.form(f"update_{index}"):
                x, y = st.columns(2)
                current_input = x.number_input(
                    f"Aktualne {pick['market']}", min_value=0.0, step=1.0,
                    value=float(pick["current"] or 0), key=f"cur_{index}"
                )
                labels = ["W trakcie", "Dobre tempo", "Zagrożony", "Trafiony", "Nietrafiony"]
                state_input = y.selectbox(
                    "Status ręczny", labels,
                    index={"pending":0,"pace":1,"risk":2,"hit":3,"miss":4}.get(pick["state"],0),
                    key=f"state_{index}"
                )
                u, v = st.columns(2)
                save = u.form_submit_button("Zapisz wynik", use_container_width=True)
                delete = v.form_submit_button("Usuń typ", use_container_width=True)
                if save:
                    pick["current"] = float(current_input)
                    pick["state"] = {"W trakcie":"pending","Dobre tempo":"pace","Zagrożony":"risk","Trafiony":"hit","Nietrafiony":"miss"}[state_input]
                    # Do not mark a live selection as won merely because it temporarily crossed the line.
                    if pick.get("live_status") == "final":
                        pick["state"] = "hit" if pick["current"] >= line_value else "miss"
                    pick["updated"] = datetime.now().strftime("%H:%M:%S")
                    st.session_state.picks[index] = pick
                    persist_data()
                    st.rerun()
                if delete:
                    st.session_state.picks.pop(index)
                    persist_data()
                    st.rerun()

def parse_coupon_text(text):
    # Tesseract często rozbija opis rynku na kilka linii. Każdą selekcję
    # analizujemy osobno — nie wolno pobierać rynku z opisu następnego gracza.
    lines = [re.sub(r"\s+", " ", x).strip() for x in text.splitlines() if x.strip()]
    markers = []
    for i, line in enumerate(lines):
        match = re.search(r"Powy(?:z|ż)ej\s+(\d+(?:[,.]\d+)?)", line, re.I)
        if match:
            markers.append((i, match))

    found = []
    for pos, (i, match) in enumerate(markers):
        # Nazwisko zwykle znajduje się przed frazą „Powyżej”.
        raw_name = line_name = lines[i][:match.start()].strip()
        raw_name = re.sub(r"^[+•*|©®()\[\]{}.,:;_\-]+\s*", "", raw_name)
        raw_name = re.sub(r"^[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]+", "", raw_name)
        # Usuń pojedyncze śmieciowe znaki/tokens dodawane przez OCR przed nazwiskiem.
        raw_name = re.sub(r"^(?:[a-zA-Z]|qę|ga|e|©)\s+", "", raw_name, flags=re.I)
        player = re.sub(r"\s+", " ", raw_name).strip(" .|_-")
        if len(player) < 5 or player.lower() in ("mycombi", "ako"):
            continue

        next_i = markers[pos + 1][0] if pos + 1 < len(markers) else len(lines)
        # Opis rynku przypisany jest tylko do bieżącej selekcji.
        segment = " ".join(lines[i:next_i]).lower()
        segment = re.sub(r"łącz\s+ne", "łączne", segment)
        segment = re.sub(r"rzut\s+ów", "rzutów", segment)

        market_patterns = [
            ("3PM", r"celnych rzut.{0,35}za 3|rzut.{0,25}za trzy|trójk|trojk|3 punkty"),
            ("REB", r"zbior|zbi[oó]r|rebound"),
            ("AST", r"asyst|assist"),
            ("PTS", r"łączn.{0,20}punk|punkty zawodnika|points"),
            ("FGA", r"rzut.{0,25}z gry|field goals attempted"),
            ("STL", r"przechwyt|steal"),
            ("BLK", r"blok|block"),
        ]
        market = next((code for code, pattern in market_patterns if re.search(pattern, segment)), None)

        found.append({
            "player": player,
            "market": market,
            "line": float(match.group(1).replace(",", ".")),
            "odds": None,
        })

    unique = []
    seen = set()
    for item in found:
        key = (item["player"].casefold(), item["market"], item["line"])
        if key not in seen:
            seen.add(key)
            unique.append(item)
    return unique

def run_ocr(uploaded_file):
    image = Image.open(BytesIO(uploaded_file.getvalue())).convert("RGB")
    # Upscale and improve contrast to help read small sportsbook text.
    scale = 2 if max(image.size) < 2200 else 1
    if scale > 1:
        image = image.resize((image.width * scale, image.height * scale))
    image = ImageOps.grayscale(image)
    image = ImageEnhance.Contrast(image).enhance(1.8)
    image = image.filter(ImageFilter.SHARPEN)
    return pytesseract.image_to_string(image, lang="eng+pol", config="--psm 6")

st.title("🏀 NBA LIVE Tracker")
st.caption("Panel do monitorowania wielu kuponów NBA Player Props")
if live_fetch_error:
    st.caption(f"⚠️ Problem z pobraniem LIVE: {live_fetch_error}")
else:
    st.caption(f"🟣 ESPN LIVE · automatyczne odświeżanie co 10 s · aktualizacja: {datetime.now().strftime('%H:%M:%S')} · zmienione wyniki: {live_updated_count}")
if github_headers():
    st.caption("☁️ Automatyczny zapis kuponów: aktywny")
else:
    st.caption("☁️ Automatyczny zapis kuponów wymaga konfiguracji tokena GitHub.")

with st.expander("🎟️ Twoje kupony", expanded=False):
    st.subheader("🎟️ Twoje kupony")
    sel_col, new_col = st.columns([3, 2])
    with sel_col:
        if st.session_state.active_coupon not in st.session_state.coupons:
            st.session_state.active_coupon = st.session_state.coupons[0]
        active_coupon = st.selectbox("Aktywny kupon", st.session_state.coupons, key="coupon_selector", index=st.session_state.coupons.index(st.session_state.active_coupon))
        st.session_state.active_coupon = active_coupon
    with new_col:
        new_coupon_name = st.text_input("Nazwa nowego kuponu", placeholder="np. Kupon wieczorny", key="new_coupon_name")
        if st.button("＋ Utwórz kupon", use_container_width=True):
            name = new_coupon_name.strip()
            if name and name not in st.session_state.coupons:
                st.session_state.coupons.append(name)
                st.session_state.active_coupon = name
                st.session_state.coupon_selector = name
                persist_data()
                st.rerun()
            elif name:
                st.warning("Kupon o takiej nazwie już istnieje.")


st.caption(f"Pracujesz teraz na: **{st.session_state.active_coupon}**")

with st.expander("📷 OCR — wczytaj screenshot kuponu", expanded=False):
    st.subheader("📷 OCR — wczytaj screenshot kuponu")
    st.write("Dodaj screenshot z Betclic. OCR automatycznie rozpozna i doda czytelne selekcje do aktywnego kuponu.")
    uploaded = st.file_uploader("Wybierz screenshot", type=["png","jpg","jpeg","webp"], key="ocr_upload")
    if uploaded:
        if st.button("🔎 Odczytaj i automatycznie dodaj typy", use_container_width=True):
            try:
                with st.spinner("Odczytuję screenshot i dodaję rozpoznane selekcje..."):
                    ocr_text = run_ocr(uploaded)
                parsed_now = parse_coupon_text(ocr_text)
                added = 0
                skipped = 0
                for item in parsed_now:
                    if item["market"] is None:
                        skipped += 1
                        continue
                    duplicate = any(
                        p["player"].casefold() == item["player"].casefold()
                        and p["market"] == item["market"]
                        and float(p["line"]) == float(item["line"])
                        for p in st.session_state.picks
                        if p.get("coupon", "Kupon 1") == st.session_state.active_coupon
                    )
                    if duplicate:
                        skipped += 1
                        continue
                    st.session_state.picks.append({
                        "player": item["player"], "team": "", "opp": "", "coupon": st.session_state.active_coupon,
                        "market": item["market"], "line": item["line"],
                        "odds": item["odds"], "current": None,
                        "state": "pending", "updated": None
                    })
                    added += 1
                if added:
                    persist_data()
                st.session_state.ocr_added = added
                st.session_state.ocr_skipped = skipped
                if not ocr_text.strip():
                    st.warning("OCR nie rozpoznał tekstu. Spróbuj wyraźniejszego screenshotu.")
                else:
                    st.success(f"Dodano automatycznie: {added} selekcji. Pominięto: {skipped} (niepewny rynek lub duplikat).")
                    st.rerun()
            except Exception as e:
                st.error(f"Nie udało się odczytać obrazu: {e}")


st.divider()
with st.expander("➕ Dodaj selekcję", expanded=False):
    st.subheader("➕ Dodaj selekcję")
    with st.form("add_pick", clear_on_submit=True):
        a,b = st.columns(2)
        player = a.text_input("Zawodnik", placeholder="np. Jayson Tatum")
        team = a.text_input("Drużyna", placeholder="np. BOS")
        opponent = b.text_input("Rywal", placeholder="np. NYK")
        market = b.selectbox("Rynek", MARKETS)
        c,d = st.columns(2)
        line = c.number_input("Linia", min_value=0.5, step=0.5, value=25.5)
        odds = d.number_input("Kurs (0 = brak)", min_value=0.0, step=0.01, value=0.0, format="%.2f")
        submitted = st.form_submit_button("＋ Dodaj do kuponu", use_container_width=True)
        if submitted:
            if not player.strip():
                st.error("Podaj nazwisko zawodnika.")
            else:
                st.session_state.picks.append({"player":player.strip(),"team":team.strip(),"opp":opponent.strip(),"coupon":st.session_state.active_coupon,"market":market,"line":float(line),"odds":float(odds) if odds>0 else None,"current":None,"state":"pending","updated":None})
                persist_data()
                st.rerun()


all_picks = st.session_state.picks
picks = [p for p in all_picks if p.get("coupon", "Kupon 1") == st.session_state.active_coupon]
with st.container(key="picks_section", border=True):
    with st.expander("📋 Selekcje — aktywny kupon", expanded=False):
        st.subheader(f"📋 Selekcje — {st.session_state.active_coupon}")
        st.caption(f"Liczba selekcji w tym kuponie: {len(picks)}")
        st.divider()
        left,right = st.columns([3,1])
        left.subheader("Twoje selekcje")
        if right.button("🗑️ Wyczyść kupon",use_container_width=True,disabled=not picks):
            st.session_state.picks=[p for p in st.session_state.picks if p.get("coupon", "Kupon 1") != st.session_state.active_coupon]
            persist_data()
            st.rerun()

        if not picks:
            st.info("Nie masz jeszcze selekcji. Dodaj pierwszy typ powyżej.")
        else:
            visible_picks = [(idx, item) for idx,item in enumerate(all_picks) if item.get("coupon", "Kupon 1") == st.session_state.active_coupon]
            # Dwie karty w rzędzie na telefonie i większych ekranach.
            for row_start in range(0, len(visible_picks), 2):
                with st.container(key=f"pick_row_{row_start}"):
                    card_cols = st.columns(2, gap="small")
                    for col_idx, (global_idx, pick_item) in enumerate(visible_picks[row_start:row_start + 2]):
                        with card_cols[col_idx]:
                            render_pick_card(pick_item, global_idx)


st.divider()
with st.expander("💾 Kopia zapasowa", expanded=False):
    st.subheader("💾 Kopia zapasowa")
    st.caption("Kupony są automatycznie zapisywane w GitHub. JSON pozostaje dodatkową kopią zapasową.")
    if not github_headers():
        st.info('W GitHub utwórz token z uprawnieniem Contents: Read and write dla repozytorium. W Streamlit Cloud → Settings → Secrets dodaj: GITHUB_TOKEN = "github_pat_TUTAJ". Nie wklejaj tokena do kodu ani na czacie. Po zapisaniu zrestartuj aplikację.')
    st.download_button("Pobierz wszystkie kupony (JSON)",data=json.dumps(all_picks,ensure_ascii=False,indent=2),file_name="nba-live-kupon.json",mime="application/json")
    restore=st.file_uploader("Wczytaj zapisany kupon JSON",type=["json"])
    if restore:
        try:
            loaded=json.load(restore)
            if isinstance(loaded,list):
                st.session_state.picks=loaded
                coupon_names = list(dict.fromkeys(p.get("coupon", "Kupon 1") for p in loaded)) or ["Kupon 1"]
                st.session_state.coupons = coupon_names
                st.session_state.active_coupon = coupon_names[0]
                st.session_state.coupon_selector = coupon_names[0]
                persist_data()
                st.success("Wszystkie kupony wczytane."); st.rerun()
            else: st.error("Nieprawidłowy format pliku.")
        except Exception: st.error("Nie udało się odczytać pliku JSON.")

