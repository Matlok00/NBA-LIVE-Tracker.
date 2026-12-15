import json
from datetime import datetime
import streamlit as st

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
div[data-baseweb="input"] input,div[data-baseweb="select"]>div {background:#100819!important;color:#f7f0ff!important}
hr {border-color:#48265f}
</style>
""", unsafe_allow_html=True)

MARKETS = ["PTS","REB","AST","PRA","PR","PA","3PM","FGA","STL","BLK"]
if "picks" not in st.session_state:
    st.session_state.picks = []

def combined_odds(picks):
    if not picks or any(not p.get("odds") for p in picks):
        return "—"
    result = 1.0
    for p in picks:
        result *= float(p["odds"])
    return f"{result:.2f}"

def status_for(p):
    if p["state"] == "hit": return "TRAFIONY"
    if p["state"] == "miss": return "NIETRAFIONY"
    if p.get("current") is None: return "BRAK DANYCH"
    if p["current"] >= p["line"]: return "LINIA ZROBIONA"
    return {"risk":"ZAGROŻONY","pace":"DOBRE TEMPO"}.get(p["state"],"W TRAKCIE")

st.title("🏀 NBA LIVE Tracker")
st.caption("Panel do monitorowania kuponów NBA Player Props")
st.warning("Tracker nie łączy się z Betcliciem i nie pobiera automatycznie statystyk LIVE. Wpisuj aktualne statystyki ręcznie. Nie pokazujemy fikcyjnych danych.")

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
            st.session_state.picks.append({"player":player.strip(),"team":team.strip(),"opp":opponent.strip(),"market":market,"line":float(line),"odds":float(odds) if odds>0 else None,"current":None,"state":"pending","updated":None})
            st.rerun()

picks = st.session_state.picks
hits = sum(1 for p in picks if p["state"]=="hit" or (p["current"] is not None and p["current"]>=p["line"]))
risks = sum(1 for p in picks if p["state"] in ("risk","miss"))
pending = sum(1 for p in picks if p["state"] not in ("hit","miss") and (p["current"] is None or p["current"]<p["line"]))

st.subheader("📊 Podsumowanie kuponu")
m1,m2,m3,m4 = st.columns(4)
m1.metric("Selekcje",len(picks)); m2.metric("Trafione",hits); m3.metric("Zagrożone",risks); m4.metric("W trakcie",pending)
st.write(f"**Łączny kurs:** {combined_odds(picks)}")
st.divider()
left,right = st.columns([3,1])
left.subheader("Twoje selekcje")
if right.button("🗑️ Wyczyść kupon",use_container_width=True,disabled=not picks):
    st.session_state.picks=[]; st.rerun()

if not picks:
    st.info("Nie masz jeszcze selekcji. Dodaj pierwszy typ powyżej.")
else:
    for i,p in enumerate(list(picks)):
        with st.container(border=True):
            detail=f"{p.get('team') or '—'} vs {p.get('opp') or '—'}"
            if p.get("odds"): detail += f" · kurs {p['odds']:.2f}"
            st.markdown(f"**{p['player']} — {p['market']} {p['line']}**  \n{detail}")
            st.markdown(f"**Status: {status_for(p)}**")
            if p["current"] is None:
                st.caption("Postęp: brak danych")
            else:
                pct=min(100,max(0,p["current"]/p["line"]*100))
                st.progress(int(pct),text=f"Postęp: {p['current']:g} / {p['line']:g} · brakuje: {max(0,p['line']-p['current']):g}")
            with st.form(f"update_{i}"):
                x,y=st.columns(2)
                current=x.number_input(f"Aktualne {p['market']}",min_value=0.0,step=1.0,value=float(p["current"] or 0),key=f"cur_{i}")
                labels=["W trakcie","Dobre tempo","Zagrożony","Trafiony","Nietrafiony"]
                state=y.selectbox("Status ręczny",labels,index={"pending":0,"pace":1,"risk":2,"hit":3,"miss":4}.get(p["state"],0),key=f"state_{i}")
                u,v=st.columns(2)
                save=u.form_submit_button("Zapisz statystyki",use_container_width=True)
                delete=v.form_submit_button("Usuń selekcję",use_container_width=True)
                if save:
                    p["current"]=float(current)
                    p["state"]={"W trakcie":"pending","Dobre tempo":"pace","Zagrożony":"risk","Trafiony":"hit","Nietrafiony":"miss"}[state]
                    if p["current"]>=p["line"]: p["state"]="hit"
                    p["updated"]=datetime.now().strftime("%H:%M:%S")
                    st.session_state.picks[i]=p; st.rerun()
                if delete:
                    st.session_state.picks.pop(i); st.rerun()

st.divider()
st.subheader("💾 Kopia zapasowa")
st.caption("Pobierz JSON, aby zachować kupon. Dane sesji Streamlit mogą zostać wyczyszczone.")
st.download_button("Pobierz kupon (JSON)",data=json.dumps(picks,ensure_ascii=False,indent=2),file_name="nba-live-kupon.json",mime="application/json")
restore=st.file_uploader("Wczytaj zapisany kupon JSON",type=["json"])
if restore:
    try:
        loaded=json.load(restore)
        if isinstance(loaded,list):
            st.session_state.picks=loaded; st.success("Kupon wczytany."); st.rerun()
        else: st.error("Nieprawidłowy format pliku.")
    except Exception: st.error("Nie udało się odczytać pliku JSON.")
