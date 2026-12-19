import React, { useEffect, useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";

type Market = "PTS"|"REB"|"AST"|"PRA"|"PR"|"PA"|"3PM"|"FGA"|"STL"|"BLK";
type Status = "pending"|"hit"|"miss"|"void";
type Pick = {id:string;player:string;team:string;opponent:string;market:Market;line:number;odds?:number;current?:number;status:Status;createdAt:number;updatedAt:number};
const KEY="nba-live-tracker-picks-v1";
const MARKETS:Market[]=["PTS","REB","AST","PRA","PR","PA","3PM","FGA","STL","BLK"];
const PURPLE="#B56CFF";

export default function App(){
 const [picks,setPicks]=useState<Pick[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [player,setPlayer]=useState(""); const [team,setTeam]=useState(""); const [opponent,setOpponent]=useState("");
 const [market,setMarket]=useState<Market>("PTS"); const [line,setLine]=useState(""); const [odds,setOdds]=useState("");
 const [tab,setTab]=useState<"active"|"history">("active");
 const [editingId,setEditingId]=useState<string|null>(null); const [currentInput,setCurrentInput]=useState("");
 useEffect(()=>{(async()=>{try{const raw=await AsyncStorage.getItem(KEY);if(raw)setPicks(JSON.parse(raw));}catch{Alert.alert("Błąd","Nie udało się odczytać zapisanych danych.");}finally{setLoaded(true);}})();},[]);
 useEffect(()=>{if(loaded)AsyncStorage.setItem(KEY,JSON.stringify(picks)).catch(()=>Alert.alert("Błąd zapisu","Nie udało się zapisać danych na urządzeniu."));},[picks,loaded]);
 const active=useMemo(()=>picks.filter(p=>p.status==="pending"),[picks]);
 const history=useMemo(()=>picks.filter(p=>p.status!=="pending"),[picks]);
 const combined=active.length&&active.every(p=>p.odds&&p.odds>1)?active.reduce((a,p)=>a*(p.odds||1),1).toFixed(2):"—";
 const visible=tab==="active"?active:history;
 function add(){
  const n=Number(line.replace(",","."));const o=odds.trim()?Number(odds.replace(",",".")):undefined;
  if(!player.trim()||!line.trim()||!Number.isFinite(n)||n<=0||(odds.trim()&&(!Number.isFinite(o)||!o||o<=1))){Alert.alert("Sprawdź dane","Wpisz zawodnika, prawidłową linię i opcjonalnie kurs większy niż 1.00.");return;}
  const now=Date.now();setPicks(old=>[{id:String(now)+Math.random().toString(36).slice(2),player:player.trim(),team:team.trim().toUpperCase(),opponent:opponent.trim().toUpperCase(),market,line:n,odds:o,status:"pending",createdAt:now,updatedAt:now},...old]);
  setPlayer("");setTeam("");setOpponent("");setLine("");setOdds("");
 }
 function saveCurrent(p:Pick){
  const n=Number(currentInput.replace(",","."));
  if(!currentInput.trim()||!Number.isFinite(n)||n<0){Alert.alert("Nieprawidłowa wartość","Wpisz liczbę większą lub równą zero.");return;}
  setPicks(old=>old.map(x=>x.id===p.id?{...x,current:n,status:n>=x.line?"hit":"pending",updatedAt:Date.now()}:x));setEditingId(null);
 }
 function settle(p:Pick,status:Status){
  const label:Record<Status,string>={pending:"w trakcie",hit:"wygrany",miss:"przegrany",void:"zwrot"};
  Alert.alert("Rozliczyć selekcję?",p.player+" — "+label[status],[{text:"Anuluj",style:"cancel"},{text:"Potwierdź",onPress:()=>setPicks(old=>old.map(x=>x.id===p.id?{...x,status,updatedAt:Date.now()}:x))}]);
 }
 function remove(p:Pick){Alert.alert("Usunąć selekcję?",p.player,[{text:"Anuluj",style:"cancel"},{text:"Usuń",style:"destructive",onPress:()=>setPicks(old=>old.filter(x=>x.id!==p.id))}]);}
 return <SafeAreaView style={s.safe}><StatusBar barStyle="light-content" backgroundColor="#100819"/><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
 <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
  <View style={s.header}><View><Text style={s.eyebrow}>PLAYER PROPS • ANDROID</Text><Text style={s.title}>NBA LIVE <Text style={{color:PURPLE}}>TRACKER</Text></Text><Text style={s.subtitle}>Monitoruj swoje selekcje w jednym miejscu</Text></View><View style={s.logo}><Text style={{fontSize:23}}>🏀</Text></View></View>
  <View style={s.notice}><Text style={s.noticeTitle}>WERSJA MVP • DANE RĘCZNE</Text><Text style={s.noticeText}>Kupony zapisują się na tym urządzeniu. Automatyczne statystyki LIVE i OCR dodamy po uruchomieniu stabilnej wersji podstawowej.</Text></View>
  <View style={s.stats}><Stat label="AKTYWNE" value={String(active.length)}/><Stat label="W HISTORII" value={String(history.length)}/><Stat label="ŁĄCZNY KURS" value={combined}/></View>
  <View style={s.card}><Text style={s.heading}>DODAJ SELEKCJĘ</Text>
   <Field label="ZAWODNIK" value={player} onChange={setPlayer} placeholder="np. Shai Gilgeous-Alexander"/>
   <View style={s.row}><View style={{flex:1}}><Field label="DRUŻYNA" value={team} onChange={setTeam} placeholder="OKC"/></View><View style={{flex:1}}><Field label="RYWAL" value={opponent} onChange={setOpponent} placeholder="CHA"/></View></View>
   <Text style={s.label}>RYNEK</Text><View style={s.markets}>{MARKETS.map(m=><Pressable key={m} onPress={()=>setMarket(m)} style={[s.market,market===m&&s.marketOn]}><Text style={[s.marketText,market===m&&{color:"#fff"}]}>{m}</Text></Pressable>)}</View>
   <View style={s.row}><View style={{flex:1}}><Field label="LINIA" value={line} onChange={setLine} placeholder="np. 29.5" keyboard="decimal-pad"/></View><View style={{flex:1}}><Field label="KURS (OPCJONALNIE)" value={odds} onChange={setOdds} placeholder="np. 1.85" keyboard="decimal-pad"/></View></View>
   <Pressable onPress={add} style={s.primary}><Text style={s.primaryText}>＋ DODAJ DO TRACKERA</Text></Pressable>
  </View>
  <View style={s.listHeader}><Text style={s.heading}>TWOJE SELEKCJE</Text><View style={s.tabs}><Pressable onPress={()=>setTab("active")} style={[s.tab,tab==="active"&&s.tabOn]}><Text style={s.tabText}>Aktywne ({active.length})</Text></Pressable><Pressable onPress={()=>setTab("history")} style={[s.tab,tab==="history"&&s.tabOn]}><Text style={s.tabText}>Historia ({history.length})</Text></Pressable></View></View>
  {!loaded?<Text style={s.empty}>Wczytuję zapisane selekcje…</Text>:visible.length===0?<Text style={s.empty}>{tab==="active"?"Nie masz aktywnych selekcji. Dodaj pierwszy typ powyżej.":"Historia jest jeszcze pusta."}</Text>:visible.map(p=><PickCard key={p.id} pick={p} editing={editingId===p.id} currentInput={currentInput} setCurrentInput={setCurrentInput} onEdit={()=>{setEditingId(p.id);setCurrentInput(p.current==null?"":String(p.current));}} onSave={()=>saveCurrent(p)} onCancel={()=>setEditingId(null)} onSettle={v=>settle(p,v)} onRemove={()=>remove(p)}/>)}
  <Text style={s.footer}>NBA LIVE Tracker • MVP 1.0 • Statystyki LIVE nie są jeszcze pobierane automatycznie.</Text>
 </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
function Stat({label,value}:{label:string;value:string}){return <View style={s.stat}><Text style={s.statValue}>{value}</Text><Text style={s.statLabel}>{label}</Text></View>;}
function Field({label,value,onChange,placeholder,keyboard}:{label:string;value:string;onChange:(v:string)=>void;placeholder:string;keyboard?:"default"|"decimal-pad"}){return <View style={{marginBottom:12}}><Text style={s.label}>{label}</Text><TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#766583" keyboardType={keyboard||"default"} style={s.input}/></View>;}
function Action({label,onPress,danger,secondary}:{label:string;onPress:()=>void;danger?:boolean;secondary?:boolean}){return <Pressable onPress={onPress} style={[s.action,secondary&&s.actionSecondary,danger&&s.actionDanger]}><Text style={s.actionText}>{label}</Text></Pressable>;}
function PickCard({pick:p,editing,currentInput,setCurrentInput,onEdit,onSave,onCancel,onSettle,onRemove}:{pick:Pick;editing:boolean;currentInput:string;setCurrentInput:(v:string)=>void;onEdit:()=>void;onSave:()=>void;onCancel:()=>void;onSettle:(v:Status)=>void;onRemove:()=>void}){
 const done=p.current!=null&&p.current>=p.line;const pct=p.current==null?0:Math.min(100,p.current/p.line*100);
 const status=p.status==="hit"||done?"LINIA ZROBIONA":p.status==="miss"?"PRZEGRANY":p.status==="void"?"ZWROT":"W TRAKCIE";
 return <View style={s.pick}><View style={s.pickTop}><View style={{flex:1}}><Text style={s.player}>{p.player}</Text><Text style={s.meta}>{p.team||"—"} vs {p.opponent||"—"} • {p.market} {p.line}{p.odds?" • @"+p.odds:""}</Text></View><Text style={[s.status,(done||p.status==="hit")?s.good:p.status==="miss"?s.bad:s.neutral]}>{status}</Text></View>
  <View style={s.progressRow}><Text style={s.meta}>Postęp: <Text style={{color:"#fff",fontWeight:"800"}}>{p.current==null?"—":p.current} / {p.line}</Text></Text><Text style={s.meta}>{p.current==null?"Brak danych":"Brakuje "+Math.max(0,p.line-p.current).toFixed(1)}</Text></View><View style={s.track}><View style={[s.fill,{width:pct+"%"}]}/></View>
  {editing?<View style={{marginTop:12}}><Text style={s.label}>AKTUALNA STATYSTYKA</Text><TextInput value={currentInput} onChangeText={setCurrentInput} keyboardType="decimal-pad" placeholder="Wpisz aktualny wynik" placeholderTextColor="#766583" style={s.input}/><View style={s.actions}><Action label="ZAPISZ" onPress={onSave}/><Action label="ANULUJ" onPress={onCancel} secondary/></View></View>:<View style={s.actions}><Action label="AKTUALIZUJ" onPress={onEdit}/><Action label="WYGRANY" onPress={()=>onSettle("hit")} secondary/></View>}
  <View style={s.actions}><Action label="PRZEGRANY" onPress={()=>onSettle("miss")} secondary/><Action label="ZWROT" onPress={()=>onSettle("void")} secondary/><Action label="USUŃ" onPress={onRemove} danger/></View>
 </View>;
}
const s=StyleSheet.create({
 safe:{flex:1,backgroundColor:"#100819"},container:{padding:16,paddingBottom:36},header:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:18},eyebrow:{color:"#BCA4D1",fontSize:10,fontWeight:"800",letterSpacing:2},title:{color:"#fff",fontSize:25,fontWeight:"900",marginTop:4},subtitle:{color:"#A995B9",fontSize:12,marginTop:4},logo:{width:48,height:48,borderRadius:16,backgroundColor:"#28163A",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#56336F"},
 notice:{backgroundColor:"#241432",borderColor:"#68418A",borderWidth:1,borderRadius:13,padding:12,marginBottom:14},noticeTitle:{color:"#D9B6FF",fontSize:10,fontWeight:"900",letterSpacing:1,marginBottom:5},noticeText:{color:"#C7B4D7",fontSize:12,lineHeight:18},
 stats:{flexDirection:"row",gap:8,marginBottom:14},stat:{flex:1,backgroundColor:"#1B1028",borderWidth:1,borderColor:"#3F2753",borderRadius:12,padding:11},statValue:{color:"#fff",fontWeight:"900",fontSize:18},statLabel:{color:"#A995B9",fontSize:9,fontWeight:"800",marginTop:4},
 card:{backgroundColor:"#1B1028",borderWidth:1,borderColor:"#48265F",borderRadius:16,padding:14,marginBottom:22},heading:{color:"#fff",fontSize:14,fontWeight:"900",letterSpacing:.7,marginBottom:13},label:{color:"#B9A7CA",fontSize:10,fontWeight:"800",letterSpacing:.8,marginBottom:6},input:{backgroundColor:"#100819",borderWidth:1,borderColor:"#48265F",borderRadius:10,color:"#fff",paddingHorizontal:12,paddingVertical:11,fontSize:14},row:{flexDirection:"row",gap:10},markets:{flexDirection:"row",flexWrap:"wrap",gap:7,marginBottom:13},market:{borderWidth:1,borderColor:"#513366",backgroundColor:"#160D21",borderRadius:9,paddingVertical:8,paddingHorizontal:12},marketOn:{backgroundColor:"#49266A",borderColor:PURPLE},marketText:{color:"#C5B2D6",fontSize:11,fontWeight:"800"},primary:{backgroundColor:PURPLE,borderRadius:11,padding:14,alignItems:"center",marginTop:2},primaryText:{color:"#170D22",fontWeight:"900",fontSize:12,letterSpacing:.6},
 listHeader:{gap:10,marginBottom:10},tabs:{flexDirection:"row",gap:8},tab:{paddingVertical:8,paddingHorizontal:12,borderRadius:20,backgroundColor:"#20132D"},tabOn:{backgroundColor:"#4B286A"},tabText:{color:"#E7D7F5",fontWeight:"700",fontSize:11},empty:{color:"#A995B9",fontSize:13,textAlign:"center",paddingVertical:25,lineHeight:20},
 pick:{backgroundColor:"#1B1028",borderWidth:1,borderColor:"#48265F",borderRadius:14,padding:13,marginBottom:10},pickTop:{flexDirection:"row",justifyContent:"space-between",gap:8,alignItems:"flex-start"},player:{color:"#fff",fontWeight:"800",fontSize:14},meta:{color:"#A995B9",fontSize:11,marginTop:4},status:{fontSize:9,fontWeight:"900"},good:{color:"#48D6A0"},bad:{color:"#FF758F"},neutral:{color:"#F5C96B"},progressRow:{flexDirection:"row",justifyContent:"space-between",marginTop:13,marginBottom:7},track:{height:7,backgroundColor:"#382447",borderRadius:9,overflow:"hidden"},fill:{height:7,backgroundColor:PURPLE,borderRadius:9},actions:{flexDirection:"row",gap:7,marginTop:10},action:{flex:1,backgroundColor:"#B56CFF",paddingVertical:9,borderRadius:9,alignItems:"center"},actionSecondary:{backgroundColor:"#38204D",borderWidth:1,borderColor:"#654084"},actionDanger:{backgroundColor:"#4A1D3B",borderWidth:1,borderColor:"#8A3768"},actionText:{color:"#fff",fontSize:9,fontWeight:"900"},footer:{color:"#776487",fontSize:10,textAlign:"center",marginTop:18,lineHeight:16}
});