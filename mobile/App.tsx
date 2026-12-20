import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert as NativeAlert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";
import { recognizeScreenshot } from "./ocr";
import { SafeAreaView } from "react-native-safe-area-context";

type Tab = "games" | "builder" | "bets" | "settings";
type NotificationSettings = {enabled:boolean;halfLine:boolean;lineReached:boolean;settled:boolean;pace:boolean;quarterEnd:boolean};
const DEFAULT_NOTIFICATIONS:NotificationSettings={enabled:false,halfLine:true,lineReached:true,settled:true,pace:false,quarterEnd:false};
const NOTIFICATION_KEY="nba-live-tracker-notifications-v1";
type Direction = "OVER" | "UNDER";
type Market = "PTS"|"REB"|"AST"|"PRA"|"3PM"|"STL"|"BLK";
type Pick = {id:string;player:string;team:string;opponent:string;market:Market;direction:Direction;line:number;odds?:number;current?:number;projection?:number;playerMinutes?:string;courtStatus?:CourtStatus;lastTrackedAt?:number;status:"pending"|"hit"|"miss"|"void";createdAt:number;notifiedHalf?:boolean;notifiedLine?:boolean;notifiedPace?:boolean;notifiedResult?:boolean;lastPeriod?:string};
type CourtStatus = "on_court"|"bench"|"unknown";
type Player = {id:string;name:string;team:string;min:string;pts:number;reb:number;ast:number;stl:number;blk:number;turnovers:number;fouls:number;played:boolean;fg:string;threePt:string;ft:string;starter?:boolean;courtStatus:CourtStatus};
type OCRCandidate = {id:string;player:string;market:Market;direction:Direction;line:number;odds?:number;raw:string};
type Game = {id:string;away:string;home:string;awayAbbr:string;homeAbbr:string;awayScore:string;homeScore:string;state:string;clock:string;period:string;players:Player[]};
const KEY="nba-live-tracker-picks-v1";
type WebAlertButton = {text:string;style?:string;onPress?:()=>void};
function showAlert(title:string,message?:string,buttons?:WebAlertButton[]){
 if(Platform.OS==="web"){
  if(buttons&&buttons.length>1){
   const action=buttons.find(button=>button.style==="destructive")||buttons[buttons.length-1];
   if(window.confirm(title+(message?"\n\n"+message:"")))action.onPress?.();
  }else window.alert(title+(message?"\n\n"+message:""));
  return;
 }
 NativeAlert.alert(title,message,buttons as any);
}
const PURPLE="#B56CFF";
const SCOREBOARD_URL="https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";
function statNumber(value:any):number{const n=Number(String(value??"0").replace(/[^0-9.-]/g,""));return Number.isFinite(n)?n:0;}
function parseBoxscore(payload:any):Player[]{
 const result:Player[]=[];
 const groups=payload?.boxscore?.players||[];
 for(const group of groups){
  const team=group?.team?.abbreviation||group?.team?.shortDisplayName||group?.team?.displayName||"";
  for(const block of group?.statistics||[]){
   const keys=(block?.keys||block?.labels||[]).map((x:any)=>String(x).toLowerCase());
   for(const row of block?.athletes||[]){
    const values=row?.stats||[];
    const get=(...names:string[])=>{const index=keys.findIndex((k:string)=>names.includes(k.toLowerCase()));return index>=0?String(values[index]??"0"):"0";};
    const athlete=row?.athlete||{};
    const name=athlete.displayName||athlete.fullName||athlete.shortName;
    if(!name)continue;
    const min=get("minutes","min");
    const fg=get("fieldgoalsmade-fieldgoalsattempted","fg","field goals");
    const three=get("threepointfieldgoalsmade-threepointfieldgoalsattempted","3pt","3p");
    const ft=get("freethrowsmade-freethrowsattempted","ft");
    const made=(value:string)=>statNumber(value.split("-")[0]);
    const pointsIndex=keys.findIndex((k:string)=>["points","pts"].includes(k));
    const points=pointsIndex>=0?statNumber(values[pointsIndex]):2*(made(fg)-made(three))+3*made(three)+made(ft);
    const existing=result.find(p=>p.id===String(athlete.id||name));
    const player:Player={id:String(athlete.id||name),name,team,min,pts:points,reb:statNumber(get("rebounds","reb")),ast:statNumber(get("assists","ast")),stl:statNumber(get("steals","stl")),blk:statNumber(get("blocks","blk")),turnovers:statNumber(get("turnovers","to")),fouls:statNumber(get("fouls","pf")),played:minutesValue(min)>0,fg,threePt:three,ft,starter:typeof athlete.starter==="boolean"?athlete.starter:undefined,courtStatus:"unknown"};
    if(existing)Object.assign(existing,player);else result.push(player);
   }
  }
 }
  const plays=Array.isArray(payload?.plays)?payload.plays:[];
 const hasStarterData=result.some(p=>typeof p.starter==="boolean");
 if(!plays.length||!hasStarterData)return result;
 const status=new Map<string,CourtStatus>();
 // Starter status is authoritative only when ESPN explicitly provides it.
 // Missing starter metadata must remain unknown, never be guessed as bench.
 for(const p of result){
  if(typeof p.starter==="boolean")status.set(p.id,p.starter?"on_court":"bench");
 }
 const normalizeName=(value:string)=>value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
 const findPlayer=(phrase:string)=>{
  const normalized=normalizeName(phrase);
  return result.filter(p=>normalized.includes(normalizeName(p.name))).sort((a,b)=>b.name.length-a.name.length)[0];
 };
 for(const play of plays){
  const description=String(play?.text||play?.description||"");
  if(!description)continue;
  const text=description.replace(/^substitution\s*:\s*/i,"").replace(/[.]+$/,"");
  const swap=text.match(/^(.+?)\s+(?:enters|checks in to)\s+(?:the )?game for\s+(.+)$/i);
  if(swap){
   const entering=findPlayer(swap[1]),leaving=findPlayer(swap[2]);
   if(entering)status.set(entering.id,"on_court");
   if(leaving)status.set(leaving.id,"bench");
   continue;
  }
  const checksOut=text.match(/^(.+?)\s+(?:leaves|checks out of)\s+(?:the )?game$/i);
  if(checksOut){const leaving=findPlayer(checksOut[1]);if(leaving)status.set(leaving.id,"bench");}
  const checksIn=text.match(/^(.+?)\s+checks in(?: to the game)?$/i);
  if(checksIn){const entering=findPlayer(checksIn[1]);if(entering)status.set(entering.id,"on_court");}
 }
 return result.map(p=>({...p,courtStatus:status.get(p.id)||"unknown"}));
}
function marketValue(player:Player,market:Market):number{return market==="PTS"?player.pts:market==="REB"?player.reb:market==="AST"?player.ast:market==="3PM"?statNumber(player.threePt.split("-")[0]):market==="STL"?player.stl:market==="BLK"?player.blk:player.pts+player.reb+player.ast;}
function minutesValue(value:string):number{const parts=value.split(":");if(parts.length===2)return statNumber(parts[0])+statNumber(parts[1])/60;return statNumber(value);}
function paceProjection(value:number,minutes:string):number|undefined{const played=minutesValue(minutes);return played>0?Math.round(value/played*48*10)/10:undefined;}
function mapScoreboard(payload:any):Game[]{
 return (payload?.events||[]).map((event:any)=>{
  const competition=event.competitions?.[0];
  const competitors=competition?.competitors||[];
  const away=competitors.find((x:any)=>x.homeAway==="away");
  const home=competitors.find((x:any)=>x.homeAway==="home");
  const status=competition?.status||event.status||{};
  const state=status.type?.state==="in"?"LIVE":status.type?.state==="post"?"FINAL":"UPCOMING";
  const start=event.date||competition?.date;
  const startLabel=start?new Date(start).toLocaleTimeString("pl-PL",{hour:"2-digit",minute:"2-digit"}):"—";
  const periodNumber=status.period||0;
  const periodLabel=state==="LIVE"?(periodNumber+". KWARTA") :state==="FINAL"?"KONIEC":"START MECZU";
  return {id:String(event.id),away:away?.team?.displayName||away?.team?.name||"Nieznana drużyna",home:home?.team?.displayName||home?.team?.name||"Nieznana drużyna",awayAbbr:away?.team?.abbreviation||"",homeAbbr:home?.team?.abbreviation||"",awayScore:away?.score??"—",homeScore:home?.score??"—",state,clock:state==="LIVE"?(status.displayClock||"—"):state==="FINAL"?"":startLabel,period:periodLabel,players:[]} as Game;
 });
}
const MARKETS:Market[]=["PTS","REB","AST","PRA","3PM","STL","BLK"];
export default function App(){
 const [tab,setTab]=useState<Tab>("games");
 const [selected,setSelected]=useState<Game|null>(null);
 const [games,setGames]=useState<Game[]>([]);
 const [loadingGames,setLoadingGames]=useState(true);
 const [gamesError,setGamesError]=useState("");
 const [boxLoading,setBoxLoading]=useState(false);
 const [boxError,setBoxError]=useState("");
 const [lastUpdated,setLastUpdated]=useState("");
 const [picks,setPicks]=useState<Pick[]>([]);
 const picksRef=useRef<Pick[]>([]);
 const gamesRef=useRef<Game[]>([]);
 const trackedPollInFlight=useRef(false);
 const scoreboardRequestInFlight=useRef(false);
 const boxscoreRequestsInFlight=useRef(new Set<string>());
 useEffect(()=>{picksRef.current=picks;},[picks]);
 useEffect(()=>{gamesRef.current=games;},[games]);
 const [loaded,setLoaded]=useState(false);
 const [notificationSettings,setNotificationSettings]=useState<NotificationSettings>(DEFAULT_NOTIFICATIONS);
 const notificationSettingsRef=useRef<NotificationSettings>(DEFAULT_NOTIFICATIONS);
 useEffect(()=>{notificationSettingsRef.current=notificationSettings;},[notificationSettings]);
 const [notificationPermission,setNotificationPermission]=useState("unknown");
 const [player,setPlayer]=useState("");const [team,setTeam]=useState("");const [opponent,setOpponent]=useState("");
 const [market,setMarket]=useState<Market>("PTS");const [direction,setDirection]=useState<Direction>("OVER");
 const [line,setLine]=useState("");const [odds,setOdds]=useState("");
 const [ocrText,setOcrText]=useState("");const [ocrLoading,setOcrLoading]=useState(false);const [ocrCandidates,setOcrCandidates]=useState<OCRCandidate[]>([]);
 const [currentId,setCurrentId]=useState<string|null>(null);const [currentValue,setCurrentValue]=useState("");
 const [backupText,setBackupText]=useState("");const [backupBusy,setBackupBusy]=useState(false);
 async function sendLocalNotification(title:string,body:string){
  if(!notificationSettingsRef.current.enabled)return;
  try{
   if(Platform.OS==="web"){
    if("Notification" in window&&Notification.permission==="granted")new Notification(title,{body});
   }else await Notifications.scheduleNotificationAsync({content:{title,body,sound:true,data:{source:"nba-live-tracker"}},trigger:null});
  }catch{}
 }
 async function enableNotifications(){
  try{
   if(Platform.OS==="web"){
    if(!("Notification" in window)){setNotificationPermission("denied");showAlert("Brak obsługi","Ta przeglądarka nie obsługuje powiadomień.");return false;}
    const permission=Notification.permission==="granted"? "granted":await Notification.requestPermission();
    setNotificationPermission(permission);
    if(permission!=="granted"){showAlert("Powiadomienia wyłączone","Zezwól tej stronie na powiadomienia w ustawieniach przeglądarki.");return false;}
    return true;
   }
   const current=await Notifications.getPermissionsAsync();
   const permission=current.granted?current:await Notifications.requestPermissionsAsync();
   setNotificationPermission(permission.granted?"granted":"denied");
   if(!permission.granted){showAlert("Powiadomienia wyłączone","Zezwól aplikacji na powiadomienia w ustawieniach Androida.");return false;}
   if(Platform.OS==="android")await Notifications.setNotificationChannelAsync("default",{name:"NBA Player Props",importance:Notifications.AndroidImportance.MAX,sound:"default",vibrationPattern:[0,250,150,250]});
   return true;
  }catch{showAlert("Błąd","Nie udało się włączyć powiadomień.");return false;}
 }
 async function toggleNotificationSetting(key:keyof NotificationSettings){
  const next=!notificationSettings[key];
  if(next&&!notificationSettings.enabled&&key!=="enabled"){
   const granted=await enableNotifications();if(!granted)return;
   const updated={...notificationSettings,enabled:true,[key]:true};setNotificationSettings(updated);await AsyncStorage.setItem(NOTIFICATION_KEY,JSON.stringify(updated));return;
  }
  if(key==="enabled"&&next){const granted=await enableNotifications();if(!granted)return;}
  const updated={...notificationSettings,[key]:next};setNotificationSettings(updated);await AsyncStorage.setItem(NOTIFICATION_KEY,JSON.stringify(updated));
 }
 async function importScreenshot(){
  try{
   const picked=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:0.9,allowsEditing:false});
   if(picked.canceled||!picked.assets?.[0]?.uri)return;
   setOcrLoading(true);setOcrCandidates([]);
   const result=await recognizeScreenshot(picked.assets[0].uri);
   const raw=(result.text||"").trim();setOcrText(raw);
   const lines=raw.split(/\r?\n/).map(x=>x.replace(/\s+/g," ").trim()).filter(Boolean);
   const marketWords:[RegExp,Market][]=[
    [/\b(pra|pts\s*\+\s*reb\s*\+\s*ast|points\s*\+\s*rebounds\s*\+\s*assists)\b/i,"PRA"],
    [/\b(pts|points|punkt(y|ów)?)\b/i,"PTS"],[/\b(reb|rebounds|zbiórk(i|a))\b/i,"REB"],
    [/\b(ast|assists|asyst(y|a))\b/i,"AST"],[/\b(3pm|3pt|3-pointers|trójk(i|a))\b/i,"3PM"],
    [/\b(stl|steals|przechwyt(y|ów))\b/i,"STL"],[/\b(blk|blocks|blok(i|ów))\b/i,"BLK"]
   ];
   const parsed:OCRCandidate[]=[];
   for(let i=0;i<lines.length;i++){
    const row=lines[i];
    const context=lines.slice(Math.max(0,i-1),Math.min(lines.length,i+2)).join(" ");
    const marketEntry=marketWords.find(([re])=>re.test(context));
    const directionMatch=context.match(/\b(over|under|więcej|mniej|powyżej|poniżej)\b/i);
    if(!marketEntry||!directionMatch)continue;
    const numberMatches=[...context.matchAll(/\b\d{1,3}(?:[.,]\d{1,2})?\b/g)].map(m=>Number(m[0].replace(",",".")));
    const afterDirection=context.slice((directionMatch.index||0)+directionMatch[0].length);
    const lineMatch=afterDirection.match(/\b(\d{1,3}(?:[.,]\d{1,2})?)\b/);
    const lineValue=lineMatch?Number(lineMatch[1].replace(",",".")):undefined;
    if(lineValue===undefined||lineValue<=0||lineValue>100)continue;
    const playerLine=lines.slice(Math.max(0,i-3),i).reverse().find(x=>
     /[A-Za-zÀ-ž]{2,}\s+[A-Za-zÀ-ž]{2,}/.test(x)&&
     !/(over|under|points|rebounds|assists|steals|blocks|three.?point|punkty|zbiórki|asysty|przechwyty|bloki|kurs|łącznie|stawka|wygrana)/i.test(x)
    );
    if(!playerLine)continue;
    const cleanPlayer=playerLine.replace(/\s+(over|under|więcej|mniej|powyżej|poniżej).*$/i,"").trim();
    if(cleanPlayer.length<5)continue;
    const direction:Direction=/under|mniej|poniżej/i.test(directionMatch[0])?"UNDER":"OVER";
    const oddsValue=numberMatches.find(n=>n>1&&n<=30&&n!==lineValue);
    const candidate:OCRCandidate={id:[i,cleanPlayer,marketEntry[1],lineValue].join("-"),player:cleanPlayer,market:marketEntry[1],direction,line:lineValue,odds:oddsValue,raw:context};
    if(!parsed.some(x=>x.player.toLowerCase()===candidate.player.toLowerCase()&&x.market===candidate.market&&x.direction===candidate.direction&&x.line===candidate.line))parsed.push(candidate);
   }
   setOcrCandidates(parsed);
   if(parsed.length===1){
    const x=parsed[0];setPlayer(x.player);setMarket(x.market);setDirection(x.direction);setLine(String(x.line));setOdds(x.odds?String(x.odds):"");
   }
   showAlert("OCR zakończony",parsed.length?("Wykryto "+parsed.length+" możliwych typów. Wybierz każdy osobno, sprawdź dane i dodaj ręcznie."):"Odczytano tekst, ale nie znaleziono kompletnych typów. Uzupełnij formularz ręcznie.");
  }catch(error:any){showAlert("Błąd OCR",error?.message||"Nie udało się odczytać screenshotu.");}
  finally{setOcrLoading(false);}
 }
 function loadOCRCandidate(candidate:OCRCandidate){
  setPlayer(candidate.player);setMarket(candidate.market);setDirection(candidate.direction);
  setLine(String(candidate.line));setOdds(candidate.odds?String(candidate.odds):"");
  showAlert("Typ wczytany","Sprawdź zawodnika, rynek, kierunek, linię i kurs. Następnie dodaj zakład.");
 }
 async function loadGames(){
  if(scoreboardRequestInFlight.current)return;
  scoreboardRequestInFlight.current=true;
  try{const response=await fetch(SCOREBOARD_URL);if(!response.ok)throw new Error("Serwer wyników zwrócił błąd "+response.status);const payload=await response.json();const nextGames=mapScoreboard(payload);setGames(nextGames);setSelected(current=>current?{...(nextGames.find(g=>g.id===current.id)||current),players:current.players}:null);setGamesError("");setLastUpdated(new Date().toLocaleTimeString("pl-PL",{hour:"2-digit",minute:"2-digit",second:"2-digit"}));}
  catch(error:any){setGamesError(error?.message||"Nie udało się pobrać wyników.");}
  finally{scoreboardRequestInFlight.current=false;setLoadingGames(false);}
 }
 async function loadBoxscore(game:Game){
  if(boxscoreRequestsInFlight.current.has(game.id))return;
  boxscoreRequestsInFlight.current.add(game.id);
  setBoxLoading(true);setBoxError("");
  try{
   const response=await fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="+encodeURIComponent(game.id));
   if(!response.ok)throw new Error("ESPN HTTP "+response.status);
   const payload=await response.json();
   const players=parseBoxscore(payload);
   if(!players.length)throw new Error("ESPN nie zwrócił tabeli zawodników dla tego meczu.");
   const updated={...game,players};
   setSelected(current=>current?.id===game.id?updated:current);
   setGames(old=>old.map(g=>g.id===game.id?updated:g));
   setPicks(old=>old.map(p=>{
    if(p.status!=="pending")return p;
    const found=players.find(x=>x.name.toLowerCase()===p.player.trim().toLowerCase());
    if(!found)return p;
    const normalize=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,"");
    const awayAliases=[game.awayAbbr,game.away].map(normalize);
    const homeAliases=[game.homeAbbr,game.home].map(normalize);
    const matchesAlias=(candidate:string,aliases:string[])=>!candidate||aliases.some(alias=>alias&&(alias===normalize(candidate)||alias.includes(normalize(candidate))||normalize(candidate).includes(alias)));
    const teamAway=matchesAlias(p.team,awayAliases),teamHome=matchesAlias(p.team,homeAliases);
    const opponentAway=matchesAlias(p.opponent,awayAliases),opponentHome=matchesAlias(p.opponent,homeAliases);
    const matchupValid=p.team&&p.opponent?(teamAway&&opponentHome)||(teamHome&&opponentAway):p.team?teamAway||teamHome:p.opponent?opponentAway||opponentHome:false;
    if(!matchupValid)return p;if(!found.played)return {...p,courtStatus:found.courtStatus,lastTrackedAt:Date.now()};const value=marketValue(found,p.market);return {...p,current:value,projection:paceProjection(value,found.min),playerMinutes:found.min,courtStatus:found.courtStatus,lastTrackedAt:Date.now()};
   }));
  }catch(error:any){setBoxError(error?.message||"Nie udało się pobrać box score.");}
  finally{boxscoreRequestsInFlight.current.delete(game.id);setBoxLoading(boxscoreRequestsInFlight.current.size>0);}
 }
 useEffect(()=>{loadGames();},[]);
 useEffect(()=>{
  const poll=()=>{if(AppState.currentState==="active")loadGames();};
  const hasLive=games.some(g=>g.state==="LIVE");
  const timer=setInterval(poll,hasLive?5000:60000);
  const subscription=AppState.addEventListener("change",state=>{if(state==="active")loadGames();});
  return ()=>{clearInterval(timer);subscription.remove();};
 },[games.some(g=>g.state==="LIVE")]);
 async function refreshTrackedPicks(){
  if(trackedPollInFlight.current)return;
  trackedPollInFlight.current=true;
  try{
  const tracked=picksRef.current.filter(p=>p.status==="pending"&&(p.team.trim()||p.opponent.trim()));
  const norm=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,"");
  const matches=(p:Pick,g:Game)=>{
   const away=[g.awayAbbr,g.away].map(norm),home=[g.homeAbbr,g.home].map(norm);
   const has=(values:string[],candidate:string)=>!!candidate&&values.some(v=>v&&(v===candidate||v.includes(candidate)||candidate.includes(v)));
   const t=norm(p.team),o=norm(p.opponent);
   if(t&&o)return (has(away,t)&&has(home,o))||(has(home,t)&&has(away,o));
   if(t)return has(away,t)||has(home,t);
   if(o)return has(away,o)||has(home,o);
   return false;
  };
  const relevant=gamesRef.current.filter(g=>(g.state==="LIVE"||g.state==="FINAL")&&tracked.some(p=>matches(p,g)));
  if(!relevant.length)return;
  const summaries=await Promise.all(relevant.map(async g=>{
   try{
    const response=await fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="+encodeURIComponent(g.id));
    if(!response.ok)return null;
    const payload=await response.json();
    return {game:g,players:parseBoxscore(payload)};
   }catch{return null;}
  }));
  const valid=summaries.filter((x):x is {game:Game;players:Player[]}=>x!==null&&x.players.length>0);
  if(!valid.length)return;
  const alerts:{title:string;body:string}[]=[];
  let changed=false;
  const nextPicks=picksRef.current.map(p=>{
   if(p.status!=="pending")return p;
   for(const entry of valid){
    if(!matches(p,entry.game))continue;
    const player=entry.players.find(x=>norm(x.name)===norm(p.player));
    if(!player){
     if(entry.game.state==="FINAL")return p;
     continue;
    }
    if(entry.game.state==="FINAL"&&!player.played){
     changed=true;
     if(!p.notifiedResult&&notificationSettingsRef.current.settled)alerts.push({title:"Zakład rozliczony · zwrot",body:p.player+" nie wystąpił w meczu."});
     return {...p,status:"void" as const,notifiedResult:true};
    }
    if(!player.played){
     const next={...p,courtStatus:player.courtStatus,lastTrackedAt:Date.now()};
     if(JSON.stringify(next)!==JSON.stringify(p))changed=true;
     return next;
    }
    const value=marketValue(player,p.market);
    const projection=paceProjection(value,player.min);
    let next={...p,current:value,projection,playerMinutes:player.min,courtStatus:player.courtStatus,lastPeriod:entry.game.period,lastTrackedAt:Date.now()};
    if(notificationSettingsRef.current.quarterEnd&&p.lastPeriod&&p.lastPeriod!==entry.game.period){alerts.push({title:"Zmiana kwarty",body:p.player+" · "+value+" "+p.market+" po "+p.lastPeriod+"."});}
    if(notificationSettingsRef.current.halfLine&&!p.notifiedHalf&&value>=p.line*0.5){
     next.notifiedHalf=true;
     alerts.push({title:"Połowa linii osiągnięta",body:p.player+" · "+value+"/"+p.line+" "+p.market+" ("+p.direction+")."});
    }
    const lineCondition=p.direction==="OVER"?value>=p.line:value>p.line;
    if(notificationSettingsRef.current.lineReached&&!p.notifiedLine&&lineCondition){
     next.notifiedLine=true;
     alerts.push({title:p.direction==="OVER"?"Linia osiągnięta":"UNDER zagrożony",body:p.player+" · "+value+"/"+p.line+" "+p.market+" ("+p.direction+")."});
    }
    if(notificationSettingsRef.current.pace&&!p.notifiedPace&&projection!==undefined&&minutesValue(player.min)>=8){
     const favourable=p.direction==="OVER"?projection>=p.line*1.15:projection<=p.line*0.85;
     const adverse=p.direction==="OVER"?projection<=p.line*0.85:projection>=p.line*1.15;
     if(favourable||adverse){
      next.notifiedPace=true;
      alerts.push({title:favourable?"Tempo sprzyja typowi":"Uwaga na tempo zawodnika",body:p.player+" · projekcja tempa: "+projection+" przy linii "+p.line+" "+p.market+"."});
     }
    }
    if(entry.game.state==="FINAL"){
     const won=p.direction==="OVER"?value>p.line:value<p.line;
     const push=value===p.line;
     const status:Pick["status"]=push?"void":won?"hit":"miss";
     if(!next.notifiedResult&&notificationSettings.settled)alerts.push({title:status==="hit"?"Zakład wygrany":status==="miss"?"Zakład przegrany":"Zakład zwrócony",body:p.player+" · wynik końcowy "+value+" "+p.market+" przy linii "+p.line+"."});
     next.status=status;next.notifiedResult=true;
    }
    if(JSON.stringify(next)!==JSON.stringify(p))changed=true;
    return next;
   }
   return p;
  });
  if(changed){picksRef.current=nextPicks;setPicks(nextPicks);}
  for(const alert of alerts)await sendLocalNotification(alert.title,alert.body);
  }finally{trackedPollInFlight.current=false;}
 }
 useEffect(()=>{
  if(!picks.some(p=>p.status==="pending"))return;
  refreshTrackedPicks();
  const timer=setInterval(()=>{if(AppState.currentState==="active")refreshTrackedPicks();},10000);
  const subscription=AppState.addEventListener("change",state=>{if(state==="active")refreshTrackedPicks();});
  return ()=>{clearInterval(timer);subscription.remove();};
 },[picks.some(p=>p.status==="pending")]);

 useEffect(()=>{if(selected&&selected.state==="LIVE"){const timer=setInterval(()=>loadBoxscore(selected),10000);return ()=>clearInterval(timer);}},[selected?.id,selected?.state]);
 useEffect(()=>{Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false})});},[]);
 useEffect(()=>{(async()=>{try{const raw=await AsyncStorage.getItem(NOTIFICATION_KEY);if(raw){const parsed=JSON.parse(raw);setNotificationSettings({...DEFAULT_NOTIFICATIONS,...parsed});}if(Platform.OS==="web"&&"Notification" in window)setNotificationPermission(Notification.permission);
    else if(Platform.OS!=="web"){const permission=await Notifications.getPermissionsAsync();setNotificationPermission(permission.granted?"granted":"denied");}}catch{} })();},[]);
 useEffect(()=>{(async()=>{try{const raw=await AsyncStorage.getItem(KEY);if(raw){const parsed=JSON.parse(raw);setPicks(parsed.map((p:any)=>({...p,direction:p.direction||"OVER"})));}}catch{showAlert("Błąd","Nie udało się odczytać zapisanych kuponów.");}finally{setLoaded(true);}})();},[]);
 useEffect(()=>{if(loaded)AsyncStorage.setItem(KEY,JSON.stringify(picks)).catch(()=>showAlert("Błąd","Nie udało się zapisać danych."));},[picks,loaded]);
 const active=picks.filter(p=>p.status==="pending");
 const history=picks.filter(p=>p.status!=="pending");
 const settledPicks=history.filter(p=>p.status==="hit"||p.status==="miss");
 const wins=settledPicks.filter(p=>p.status==="hit").length;
 const losses=settledPicks.filter(p=>p.status==="miss").length;
 const gradedWithOdds=settledPicks.filter(p=>typeof p.odds==="number"&&p.odds>1);
 const unitProfit=gradedWithOdds.reduce((sum,p)=>sum+(p.status==="hit"?(p.odds!-1):-1),0);
 const roi=gradedWithOdds.length?unitProfit/gradedWithOdds.length*100:undefined;
 const winRate=settledPicks.length?wins/settledPicks.length*100:undefined;
 const marketStats=MARKETS.map(m=>{const rows=settledPicks.filter(p=>p.market===m);const priced=rows.filter(p=>typeof p.odds==="number"&&p.odds>1);const profit=priced.reduce((sum,p)=>sum+(p.status==="hit"?(p.odds!-1):-1),0);return {market:m,w:rows.filter(p=>p.status==="hit").length,l:rows.filter(p=>p.status==="miss").length,roi:priced.length?profit/priced.length*100:undefined};}).filter(x=>x.w+x.l>0);
 function isValidBackupPick(value:any):value is Pick{
  return !!value&&typeof value==="object"&&typeof value.id==="string"&&typeof value.player==="string"&&typeof value.team==="string"&&typeof value.opponent==="string"&&MARKETS.includes(value.market)&&(["OVER","UNDER"] as string[]).includes(value.direction)&&typeof value.line==="number"&&Number.isFinite(value.line)&&value.line>0&&(["pending","hit","miss","void"] as string[]).includes(value.status)&&typeof value.createdAt==="number"&&Number.isFinite(value.createdAt)&&(value.odds===undefined||(typeof value.odds==="number"&&Number.isFinite(value.odds)&&value.odds>1));
 }
 async function exportBackup(){
  if(!loaded){showAlert("Dane niegotowe","Poczekaj, aż aplikacja wczyta zapisane zakłady.");return;}
  setBackupBusy(true);
  try{
   const payload={app:"NBA LIVE Tracker",schemaVersion:1,exportedAt:new Date().toISOString(),picks};
   const backup=JSON.stringify(payload,null,2);
   if(Platform.OS==="web"){
    await navigator.clipboard.writeText(backup);
    showAlert("Kopia skopiowana","JSON kopii zapasowej skopiowano do schowka.");
   }else await Share.share({title:"Kopia zapasowa NBA LIVE Tracker",message:backup});
  }catch(error:any){showAlert("Eksport nieudany",error?.message||"Nie udało się przygotować kopii zapasowej.");}
  finally{setBackupBusy(false);}
 }
 function importBackup(){
  try{
   const payload=JSON.parse(backupText);
   if(!payload||payload.app!=="NBA LIVE Tracker"||payload.schemaVersion!==1||!Array.isArray(payload.picks)||!payload.picks.every(isValidBackupPick)){
    throw new Error("Plik ma nieprawidłowy format lub zawiera niepoprawne zakłady.");
   }
   const unique=new Map<string,Pick>();
   for(const p of payload.picks)unique.set(p.id,p);
   const restored=[...unique.values()];
   showAlert("Przywrócić kopię zapasową?", "Znaleziono "+restored.length+" zakładów. Obecna historia zostanie zastąpiona.",[
    {text:"Anuluj",style:"cancel"},
    {text:"Przywróć",style:"destructive",onPress:()=>{picksRef.current=restored;setPicks(restored);setBackupText("");showAlert("Gotowe","Przywrócono "+restored.length+" zakładów.");}}
   ]);
  }catch(error:any){showAlert("Nieprawidłowa kopia",error?.message||"Wklej poprawny JSON kopii zapasowej.");}
 }
 function addPick(){
  const n=Number(line.replace(",","."));const o=odds.trim()?Number(odds.replace(",",".")):undefined;
  if(!player.trim()||!team.trim()||!opponent.trim()||team.trim().toLowerCase()===opponent.trim().toLowerCase()||!line.trim()||!Number.isFinite(n)||n<=0||(odds.trim()&&(!Number.isFinite(o)||!o||o<=1))){showAlert("Nieprawidłowe dane","Wpisz zawodnika, drużynę, rywala oraz poprawną linię i kurs. Drużyna i rywal muszą być różni.");return;}
  setPicks(old=>[{id:String(Date.now()),player:player.trim(),team:team.trim(),opponent:opponent.trim(),market,direction,line:n,odds:o,status:"pending",createdAt:Date.now()},...old]);
  setPlayer("");setTeam("");setOpponent("");setLine("");setOdds("");setTab("bets");
 }
 function updateCurrent(p:Pick){
  const n=Number(currentValue.replace(",","."));
  if(!currentValue.trim()||!Number.isFinite(n)||n<0){showAlert("Błędna wartość","Wpisz aktualną statystykę.");return;}
  setPicks(old=>old.map(x=>x.id===p.id?{...x,current:n,status:"pending"}:x));setCurrentId(null);setCurrentValue("");
 }
 function settle(p:Pick,status:Pick["status"]){setPicks(old=>old.map(x=>x.id===p.id?{...x,status}:x));}
 function deletePick(p:Pick){
  showAlert("Usunąć zakład?",p.player+" · "+p.direction+" "+p.line+" "+p.market,[
   {text:"Anuluj",style:"cancel"},
   {text:"Usuń",style:"destructive",onPress:()=>setPicks(old=>old.filter(x=>x.id!==p.id))}
  ]);
 }
 const title=selected?selected.away+" vs "+selected.home:"NBA LIVE TRACKER";
 return <SafeAreaView style={s.safe}><StatusBar barStyle="light-content" backgroundColor="#100819"/><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
 <View style={s.header}><View><Text style={s.eyebrow}>NBA • PLAYER PROPS</Text><Text style={s.brand}>{selected?"SZCZEGÓŁY MECZU":"NBA LIVE TRACKER"}</Text></View><View style={s.ball}><Text style={{fontSize:22}}>🏀</Text></View></View>
 {selected?<ScrollView contentContainerStyle={s.content}>
  <Pressable onPress={()=>setSelected(null)}><Text style={s.back}>‹  WSZYSTKIE MECZE</Text></Pressable><Pressable onPress={()=>loadBoxscore(selected)} style={s.smallButton}><Text style={s.primaryText}>↻ ODŚWIEŻ BOX SCORE</Text></Pressable>
  <View style={s.scoreCard}><Text style={s.teamName}>{selected.away}</Text><View style={s.scoreLine}><Text style={s.score}>{selected.awayScore}</Text><View style={{alignItems:"center"}}><Text style={s.live}>{selected.state==="LIVE"?"● LIVE":selected.state==="FINAL"?"KONIEC":"NADCHODZĄCY"}</Text><Text style={s.clock}>{selected.period}</Text><Text style={s.clock}>{selected.clock}</Text></View><Text style={s.score}>{selected.homeScore}</Text></View><Text style={[s.teamName,{textAlign:"right"}]}>{selected.home}</Text></View>
  <View style={s.sectionRow}><Text style={s.sectionTitle}>BOX SCORE</Text><Text style={s.muted}>DANE ESPN</Text></View>{boxLoading&&<Text style={s.note}>Pobieranie statystyk zawodników…</Text>}{boxError!==""&&<View style={s.panel}><Text style={s.note}>{boxError}</Text><Pressable onPress={()=>loadBoxscore(selected)}><Text style={s.live}>SPRÓBUJ PONOWNIE</Text></Pressable></View>}{selected.players.length>0?<><View style={s.boxHead}><Text style={[s.boxCell,s.boxName]}>ZAWODNIK</Text>{["MIN","PTS","REB","AST","STL","BLK"].map(x=><Text key={x} style={s.boxCell}>{x}</Text>)}</View>{selected.players.map(p=><View key={p.id} style={s.boxRow}><View style={s.boxName}><Text style={s.boxPlayer}>{p.name}</Text><Text style={s.muted}>{p.team} · FG {p.fg} · 3P {p.threePt} · FT {p.ft} · TO {p.turnovers} · PF {p.fouls}</Text></View>{[p.min,String(p.pts),String(p.reb),String(p.ast),String(p.stl),String(p.blk)].map((v,i)=><Text key={i} style={s.boxCell}>{v}</Text>)}</View>)}</>:<View style={s.panel}><Text style={s.note}>Box score nie został jeszcze pobrany. Naciśnij „ODŚWIEŻ BOX SCORE”. Statystyki będą dostępne, gdy ESPN opublikuje dane meczu.</Text></View>}
 </ScrollView>:<ScrollView contentContainerStyle={s.content}>
 {tab==="games"&&<><View style={s.sectionRow}><Text style={s.sectionTitle}>MECZE NBA</Text><Pressable onPress={loadGames}><Text style={s.live}>↻ ODŚWIEŻ</Text></Pressable></View><Text style={s.note}>DANE ESPN · AUTOAKTUALIZACJA: LIVE 5 SEK. / POZA LIVE 60 SEK. {lastUpdated?"· OSTATNIO: "+lastUpdated:""}</Text>{loadingGames&&games.length===0?<View style={s.panel}><Text style={s.note}>Pobieranie terminarza i wyników NBA…</Text></View>:null}{gamesError&&games.length===0?<View style={s.panel}><Text style={s.note}>Nie udało się pobrać meczów: {gamesError}</Text><Pressable onPress={loadGames} style={s.smallButton}><Text style={s.primaryText}>SPRÓBUJ PONOWNIE</Text></Pressable></View>:null}{!loadingGames&&games.length===0&&!gamesError?<View style={s.panel}><Text style={s.note}>Brak spotkań w aktualnym zestawieniu ESPN.</Text></View>:null}{games.map(g=><Pressable key={g.id} onPress={()=>{setSelected(g);loadBoxscore(g);}} style={s.gameCard}><View style={s.gameTop}><Text style={s.muted}>{g.state==="LIVE"?"● MECZ NA ŻYWO":g.state==="FINAL"?"MECZ ZAKOŃCZONY":"NADCHODZĄCY"}</Text><Text style={g.state==="LIVE"?s.live:s.muted}>{g.state==="LIVE"?g.period+" · "+g.clock:g.state==="FINAL"?"KONIEC":g.clock}</Text></View><View style={s.gameTeam}><Text style={s.gameName}>{g.away}</Text><Text style={s.gameScore}>{g.awayScore}</Text></View><View style={s.gameTeam}><Text style={s.gameName}>{g.home}</Text><Text style={s.gameScore}>{g.homeScore}</Text></View><Text style={s.tap}>DOTKNIJ, ABY ZOBACZYĆ MECZ  ›</Text></Pressable>)}</>}
 {tab==="builder"&&<><Text style={s.sectionTitle}>TWORZENIE KUPONU</Text><View style={s.panel}><Text style={s.note}>IMPORT SCREENSHOTU BETCLIC · OCR LOKALNIE NA TELEFONIE</Text><Pressable style={s.upload} onPress={importScreenshot}><Text style={s.uploadIcon}>▧</Text><Text style={s.uploadTitle}>{ocrLoading?"ODCZYTYWANIE...":"WYBIERZ SCREENSHOT BETCLIC"}</Text><Text style={s.note}>Po odczycie sprawdź każde pole przed zapisaniem zakładu</Text></Pressable>{ocrText!==""&&<><Text style={s.fieldLabel}>ODCZYTANY TEKST – DO WERYFIKACJI</Text><TextInput value={ocrText} onChangeText={setOcrText} multiline style={[s.input,{minHeight:90,textAlignVertical:"top"}]} placeholderTextColor="#79698A"/></>}{ocrCandidates.length>0&&<><Text style={s.fieldLabel}>WYKRYTE TYPY · {ocrCandidates.length}</Text>{ocrCandidates.map((candidate,index)=><Pressable key={candidate.id} onPress={()=>loadOCRCandidate(candidate)} style={[s.historyRow,{borderWidth:1,borderColor:"#513366"}]}><View style={{flex:1,paddingRight:8}}><Text style={s.gameName}>{index+1}. {candidate.player}</Text><Text style={s.note}>{candidate.direction} {candidate.line} {candidate.market}{candidate.odds?" · @"+candidate.odds:""} · DO WERYFIKACJI</Text></View><Text style={s.live}>WCZYTAJ ›</Text></Pressable>)}</>}<Text style={s.fieldLabel}>ZAWODNIK</Text><TextInput value={player} onChangeText={setPlayer} placeholder="np. Shai Gilgeous-Alexander" placeholderTextColor="#79698A" style={s.input}/><View style={s.twoCol}><View style={{flex:1}}><Text style={s.fieldLabel}>DRUŻYNA</Text><TextInput value={team} onChangeText={setTeam} placeholder="OKC" placeholderTextColor="#79698A" style={s.input}/></View><View style={{flex:1}}><Text style={s.fieldLabel}>RYWAL</Text><TextInput value={opponent} onChangeText={setOpponent} placeholder="CHA" placeholderTextColor="#79698A" style={s.input}/></View></View><Text style={s.fieldLabel}>SZYBKI WYBÓR MECZU I DRUŻYNY</Text>{games.filter(g=>g.state!=="FINAL").map(g=><View key={g.id} style={{marginBottom:8}}><Text style={s.note}>{g.away} vs {g.home}</Text><View style={s.twoCol}><Pressable onPress={()=>{setTeam(g.awayAbbr);setOpponent(g.homeAbbr);}} style={[s.direction,team===g.awayAbbr&&opponent===g.homeAbbr&&s.chipOn]}><Text style={s.chipText}>{g.awayAbbr} · GOŚCIE</Text></Pressable><Pressable onPress={()=>{setTeam(g.homeAbbr);setOpponent(g.awayAbbr);}} style={[s.direction,team===g.homeAbbr&&opponent===g.awayAbbr&&s.chipOn]}><Text style={s.chipText}>{g.homeAbbr} · GOSPODARZE</Text></Pressable></View></View>)}<Text style={s.fieldLabel}>RYNEK</Text><View style={s.chips}>{MARKETS.map(m=><Pressable key={m} onPress={()=>setMarket(m)} style={[s.chip,market===m&&s.chipOn]}><Text style={s.chipText}>{m}</Text></Pressable>)}</View><Text style={s.fieldLabel}>KIERUNEK</Text><View style={s.twoCol}><Pressable onPress={()=>setDirection("OVER")} style={[s.direction,direction==="OVER"&&s.chipOn]}><Text style={s.chipText}>OVER</Text></Pressable><Pressable onPress={()=>setDirection("UNDER")} style={[s.direction,direction==="UNDER"&&s.chipOn]}><Text style={s.chipText}>UNDER</Text></Pressable></View><View style={s.twoCol}><View style={{flex:1}}><Text style={s.fieldLabel}>LINIA</Text><TextInput value={line} onChangeText={setLine} keyboardType="decimal-pad" placeholder="29.5" placeholderTextColor="#79698A" style={s.input}/></View><View style={{flex:1}}><Text style={s.fieldLabel}>KURS</Text><TextInput value={odds} onChangeText={setOdds} keyboardType="decimal-pad" placeholder="1.85" placeholderTextColor="#79698A" style={s.input}/></View></View><Pressable onPress={addPick} style={s.primary}><Text style={s.primaryText}>＋ DODAJ ZAKŁAD</Text></Pressable></View></>}
 {tab==="settings"&&<><Text style={s.sectionTitle}>KOPIA ZAPASOWA DANYCH</Text><View style={s.panel}><Text style={s.note}>Eksportuj zakłady i historię do tekstowej kopii JSON. Przywracanie zastępuje obecną listę zakładów, dlatego przed importem sprawdź zawartość kopii.</Text><Pressable onPress={exportBackup} disabled={backupBusy||!loaded} style={s.smallButton}><Text style={s.primaryText}>{backupBusy?"PRZYGOTOWYWANIE...":"EKSPORTUJ KOPIĘ ZAPASOWĄ"}</Text></Pressable><Text style={s.fieldLabel}>PRZYWRACANIE · WKLEJ TREŚĆ KOPII JSON</Text><TextInput value={backupText} onChangeText={setBackupText} multiline autoCapitalize="none" style={[s.input,{minHeight:110,textAlignVertical:"top"}]} placeholder="Wklej tutaj zawartość kopii zapasowej..." placeholderTextColor="#79698A"/><Pressable onPress={importBackup} disabled={!backupText.trim()} style={[s.smallButton,!backupText.trim()&&{opacity:0.45}]}><Text style={s.primaryText}>SPRAWDŹ I PRZYWRÓĆ KOPIĘ</Text></Pressable></View><Text style={s.sectionTitle}>USTAWIENIA POWIADOMIEŃ</Text><View style={s.panel}><Text style={s.note}>Wybierz, o jakich momentach Twoich zakładów aplikacja ma Cię informować. Każde zdarzenie wysyła maksymalnie jedno powiadomienie na typ.</Text>{([{key:"enabled",label:"Powiadomienia",description:"Główny przełącznik wszystkich alertów."},{key:"halfLine",label:"50% linii",description:"Gdy zawodnik osiągnie połowę wymaganej statystyki."},{key:"lineReached",label:"Linia osiągnięta / UNDER zagrożony",description:"OVER: linia zaliczona. UNDER: zawodnik przekroczył linię."},{key:"settled",label:"Rozliczenie zakładu",description:"Informacja o wygranej, przegranej lub zwrocie po meczu."},{key:"pace",label:"Alert tempa",description:"Gdy tempo statystyk wyraźnie sprzyja typowi albo mu zagraża."},{key:"quarterEnd",label:"Zmiana kwarty",description:"Krótkie podsumowanie statystyk zawodnika przy rozpoczęciu kolejnej kwarty."}] as const).map(item=><Pressable key={item.key} onPress={()=>toggleNotificationSetting(item.key)} style={s.settingRow}><View style={{flex:1,paddingRight:12}}><Text style={s.gameName}>{item.label}</Text><Text style={s.note}>{item.description}</Text></View><View style={[s.toggle,notificationSettings[item.key]&&s.toggleOn]}><View style={[s.toggleDot,notificationSettings[item.key]&&s.toggleDotOn]}/></View></Pressable>)}<Text style={s.note}>Uprawnienia Androida: {notificationPermission==="granted"?"dozwolone":notificationPermission==="denied"?"zablokowane":"nieustalone"}.</Text><Pressable onPress={()=>notificationSettings.enabled?sendLocalNotification("NBA LIVE Tracker","Powiadomienia działają poprawnie."):showAlert("Powiadomienia wyłączone","Najpierw włącz główny przełącznik powiadomień.")} style={s.smallButton}><Text style={s.primaryText}>WYŚLIJ POWIADOMIENIE TESTOWE</Text></Pressable></View><View style={s.panel}><Text style={s.sectionTitle}>WAŻNE O DZIAŁANIU LIVE</Text><Text style={s.note}>Alerty statystyczne działają, gdy aplikacja jest otwarta i ma dostęp do aktualizacji ESPN. Po zamknięciu aplikacji lub zatrzymaniu jej przez Androida nie ma gwarancji powiadomień w tle. Do niezawodnych alertów przy zamkniętej aplikacji potrzebny będzie później serwer i zdalne powiadomienia push.</Text></View></>}
 {tab==="bets"&&<><View style={s.sectionRow}><Text style={s.sectionTitle}>TWOJE ZAKŁADY</Text><Text style={s.muted}>{active.length} AKTYWNE</Text></View>
 {history.length>0&&<View style={s.panel}><Text style={s.sectionTitle}>ANALITYKA WYNIKÓW</Text><View style={s.analyticsGrid}><View style={s.analyticsTile}><Text style={s.analyticsValue}>{settledPicks.length}</Text><Text style={s.analyticsLabel}>ROZLICZONE</Text></View><View style={s.analyticsTile}><Text style={s.analyticsValue}>{wins}–{losses}</Text><Text style={s.analyticsLabel}>W/L</Text></View><View style={s.analyticsTile}><Text style={s.analyticsValue}>{winRate==null?"—":winRate.toFixed(1)+"%"}</Text><Text style={s.analyticsLabel}>WIN RATE</Text></View><View style={s.analyticsTile}><Text style={[s.analyticsValue,{color:roi==null?"#DCCFE8":roi>=0?"#49D9A2":"#FF7777"}]}>{roi==null?"—":(roi>0?"+":"")+roi.toFixed(1)+"%"}</Text><Text style={s.analyticsLabel}>ROI · 1 J. STAWKI</Text></View><View style={s.analyticsTile}><Text style={[s.analyticsValue,{color:unitProfit>=0?"#49D9A2":"#FF7777"}]}>{gradedWithOdds.length?(unitProfit>0?"+":"")+unitProfit.toFixed(2):"—"}</Text><Text style={s.analyticsLabel}>ZYSK W JEDNOSTKACH</Text></View></View><Text style={s.note}>ROI liczone tylko dla rozliczonych typów z zapisanym kursem, przy założeniu stawki 1 jednostki na typ. Zwroty są wyłączone. Win rate nie uwzględnia zwrotów.</Text>{marketStats.length>0&&<><Text style={s.fieldLabel}>WYNIKI WEDŁUG RYNKU</Text>{marketStats.map(x=><View key={x.market} style={s.marketStatRow}><Text style={s.gameName}>{x.market}</Text><Text style={s.muted}>{x.w} W · {x.l} L · {x.w+x.l} typów{x.roi==null?"":" · ROI "+(x.roi>0?"+":"")+x.roi.toFixed(1)+"%"}</Text></View>)}</>}</View>}
{!loaded?<Text style={s.note}>Wczytywanie…</Text>:picks.length===0?<View style={s.panel}><Text style={s.empty}>Nie masz jeszcze zakładów.</Text><Pressable onPress={()=>setTab("builder")} style={s.primary}><Text style={s.primaryText}>UTWÓRZ PIERWSZY KUPON</Text></Pressable></View>:<>{active.map(p=><View key={p.id} style={s.pickCard}><View style={s.sectionRow}><Text style={s.pickPlayer}>{p.player}</Text><Text style={s.live}>{p.status==="pending"?"W TRAKCIE":p.status.toUpperCase()}</Text></View><Text style={s.note}>{p.team||"—"} vs {p.opponent||"—"} · {p.direction} {p.line} {p.market}{p.odds?" · @"+p.odds:""}</Text><Text style={s.note}>{p.courtStatus==="on_court"?"● ZAWODNIK NA BOISKU":p.courtStatus==="bench"?"◌ ZAWODNIK NA ŁAWCE":"? STATUS NA BOISKU: BRAK DANYCH"} · {p.lastTrackedAt?"ESPN "+new Date(p.lastTrackedAt).toLocaleTimeString("pl-PL",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"OCZEKIWANIE NA DANE ESPN"}</Text><View style={s.sectionRow}><Text style={s.progress}>{p.current??"—"} / {p.line}</Text><Text style={s.note}>{p.projection!=null?"Tempo 48 min: "+p.projection+" · ":""}{p.current==null?"Brak aktualnych danych":(p.direction==="OVER"?(p.current>=p.line?"linia przekroczona":"brakuje "+(p.line-p.current).toFixed(1)):(p.current>p.line?"przekroczono o "+(p.current-p.line).toFixed(1):"zapas "+(p.line-p.current).toFixed(1)))}</Text></View>{p.current!=null&&<View style={s.progressTrack}><View style={[s.progressFill,{width:`${Math.min(100,p.current/p.line*100)}%`}]}/></View>}{currentId===p.id?<View style={s.twoCol}><TextInput value={currentValue} onChangeText={setCurrentValue} keyboardType="decimal-pad" placeholder="Aktualna statystyka" placeholderTextColor="#79698A" style={[s.input,{flex:1}]}/><Pressable onPress={()=>updateCurrent(p)} style={s.smallButton}><Text style={s.primaryText}>ZAPISZ</Text></Pressable></View>:<Pressable onPress={()=>{setCurrentId(p.id);setCurrentValue(p.current==null?"":String(p.current));}} style={s.smallButton}><Text style={s.primaryText}>AKTUALIZUJ RĘCZNIE</Text></Pressable>}<View style={s.twoCol}><Pressable onPress={()=>settle(p,"hit")}><Text style={s.actionLink}>WYGRANY</Text></Pressable><Pressable onPress={()=>settle(p,"miss")}><Text style={s.actionLink}>PRZEGRANY</Text></Pressable><Pressable onPress={()=>settle(p,"void")}><Text style={s.actionLink}>ZWROT</Text></Pressable><Pressable onPress={()=>deletePick(p)}><Text style={s.actionLink}>USUŃ</Text></Pressable></View></View>)}{history.length>0&&<><Text style={s.sectionTitle}>HISTORIA</Text>{history.map(p=><View key={p.id} style={s.historyRow}><View style={{flex:1,paddingRight:8}}><Text style={s.gameName}>{p.player} · {p.direction} {p.line} {p.market}</Text><Text style={s.muted}>{p.status.toUpperCase()}</Text></View><Pressable onPress={()=>deletePick(p)}><Text style={s.actionLink}>USUŃ</Text></Pressable></View>)}</>}</>}</>}
 </ScrollView>}
 <View style={s.nav}>{([{id:"games",label:"MECZE",icon:"▦"},{id:"builder",label:"KUPONY",icon:"＋"},{id:"bets",label:"ZAKŁADY",icon:"◷"},{id:"settings",label:"USTAWIENIA",icon:"⚙"}] as const).map(x=><Pressable key={x.id} onPress={()=>{setSelected(null);setTab(x.id);}} style={s.navItem}><Text style={[s.navIcon,tab===x.id&&s.navActive]}>{x.icon}</Text><Text style={[s.navLabel,tab===x.id&&s.navActive]}>{x.label}</Text></Pressable>)}</View>
 </KeyboardAvoidingView></SafeAreaView>;
}
const s=StyleSheet.create({
 boxHead:{flexDirection:"row",backgroundColor:"#2B1A39",paddingVertical:10,borderTopLeftRadius:9,borderTopRightRadius:9},boxRow:{flexDirection:"row",backgroundColor:"#1B1028",borderBottomWidth:1,borderBottomColor:"#33213F",paddingVertical:10,alignItems:"center"},boxCell:{color:"#DCCFE8",fontSize:9,width:37,textAlign:"center",fontWeight:"800"},boxName:{flex:1,paddingLeft:8,minWidth:95},boxPlayer:{color:"#fff",fontSize:10,fontWeight:"800"},
 safe:{flex:1,backgroundColor:"#100819"},header:{paddingHorizontal:18,paddingTop:12,paddingBottom:14,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:"#2D1C3B"},eyebrow:{color:"#BCA4D1",fontSize:9,fontWeight:"900",letterSpacing:2},brand:{color:"#fff",fontSize:20,fontWeight:"900",marginTop:4},ball:{width:42,height:42,borderRadius:14,backgroundColor:"#28163A",alignItems:"center",justifyContent:"center"},content:{padding:16,paddingBottom:28},sectionRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:12},sectionTitle:{color:"#fff",fontSize:15,fontWeight:"900",letterSpacing:.5,marginTop:8,marginBottom:12},muted:{color:"#9E8CAD",fontSize:9,fontWeight:"800"},gameCard:{backgroundColor:"#1B1028",borderWidth:1,borderColor:"#3E2851",borderRadius:15,padding:15,marginBottom:12},gameTop:{flexDirection:"row",justifyContent:"space-between",marginBottom:12},gameTeam:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginVertical:5},gameName:{color:"#F7F1FC",fontSize:14,fontWeight:"700"},gameScore:{color:"#fff",fontSize:21,fontWeight:"900",minWidth:35,textAlign:"right"},live:{color:"#49D9A2",fontSize:9,fontWeight:"900"},tap:{color:"#B78AE0",fontSize:9,fontWeight:"800",marginTop:13},nav:{flexDirection:"row",backgroundColor:"#170D22",borderTopWidth:1,borderTopColor:"#382348",paddingTop:10,paddingBottom:7},navItem:{flex:1,alignItems:"center",gap:3},navIcon:{color:"#8E7A9F",fontSize:20,fontWeight:"800"},navLabel:{color:"#8E7A9F",fontSize:9,fontWeight:"900",letterSpacing:.5},navActive:{color:"#C78AFF"},back:{color:"#C78AFF",fontSize:12,fontWeight:"900",marginBottom:14},scoreCard:{backgroundColor:"#1B1028",borderRadius:16,borderWidth:1,borderColor:"#4A3060",padding:15,marginBottom:20},teamName:{color:"#D9CBE5",fontSize:12,fontWeight:"800"},scoreLine:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginVertical:12},score:{color:"#fff",fontSize:38,fontWeight:"900"},clock:{color:"#D6C5E5",fontSize:11,fontWeight:"800",marginTop:4},note:{color:"#9584A5",fontSize:10,lineHeight:15,marginBottom:10},tableHead:{flexDirection:"row",backgroundColor:"#2B1A39",paddingVertical:10},tableRow:{flexDirection:"row",backgroundColor:"#1B1028",borderBottomWidth:1,borderBottomColor:"#33213F",paddingVertical:12},cell:{color:"#DCCFE8",fontSize:10,width:48,textAlign:"center",fontWeight:"700"},nameCell:{width:170,textAlign:"left",paddingLeft:9},playerName:{color:"#fff"},panel:{backgroundColor:"#1B1028",borderWidth:1,borderColor:"#432B56",borderRadius:15,padding:14,marginBottom:14},upload:{borderWidth:1,borderStyle:"dashed",borderColor:"#76509A",borderRadius:12,padding:18,alignItems:"center",marginVertical:12},uploadIcon:{fontSize:28,color:"#C78AFF"},uploadTitle:{color:"#E5D2F5",fontWeight:"900",fontSize:12,marginVertical:7},fieldLabel:{color:"#B9A7CA",fontSize:9,fontWeight:"900",letterSpacing:1,marginTop:10,marginBottom:6},input:{backgroundColor:"#100819",borderWidth:1,borderColor:"#48265F",borderRadius:10,color:"#fff",paddingHorizontal:12,paddingVertical:10,fontSize:13,minWidth:0},twoCol:{flexDirection:"row",gap:9,marginTop:8,alignItems:"center"},chips:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:5},chip:{borderWidth:1,borderColor:"#513366",backgroundColor:"#160D21",borderRadius:9,paddingVertical:8,paddingHorizontal:12},chipOn:{backgroundColor:"#49266A",borderColor:PURPLE},chipText:{color:"#fff",fontSize:11,fontWeight:"900"},direction:{flex:1,alignItems:"center",padding:12,borderRadius:9,backgroundColor:"#21152C",borderWidth:1,borderColor:"#513366"},primary:{backgroundColor:PURPLE,borderRadius:11,padding:14,alignItems:"center",marginTop:15},primaryText:{color:"#170D22",fontWeight:"900",fontSize:11},pickCard:{backgroundColor:"#1B1028",borderWidth:1,borderColor:"#432B56",borderRadius:14,padding:13,marginBottom:12},pickPlayer:{color:"#fff",fontSize:13,fontWeight:"900",flex:1},progress:{color:"#C78AFF",fontSize:21,fontWeight:"900"},progressTrack:{height:6,backgroundColor:"#382447",borderRadius:8,overflow:"hidden",marginBottom:10},progressFill:{height:6,backgroundColor:PURPLE},smallButton:{backgroundColor:"#B56CFF",padding:12,borderRadius:9,alignItems:"center",marginTop:9},actionLink:{color:"#C78AFF",fontSize:10,fontWeight:"900",paddingVertical:12},historyRow:{flexDirection:"row",justifyContent:"space-between",padding:12,backgroundColor:"#1B1028",borderRadius:9,marginBottom:7},analyticsGrid:{flexDirection:"row",flexWrap:"wrap",gap:8},analyticsTile:{width:"48%",flexGrow:1,backgroundColor:"#100819",borderRadius:10,padding:12},analyticsValue:{color:"#fff",fontSize:21,fontWeight:"900"},analyticsLabel:{color:"#9E8CAD",fontSize:9,fontWeight:"900",marginTop:4},marketStatRow:{flexDirection:"row",justifyContent:"space-between",paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#382447"},settingRow:{flexDirection:"row",alignItems:"center",paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#382447"},toggle:{width:44,height:25,borderRadius:20,backgroundColor:"#44344F",padding:3,justifyContent:"center"},toggleOn:{backgroundColor:"#7542A0"},toggleDot:{width:19,height:19,borderRadius:10,backgroundColor:"#B7A7C5"},toggleDotOn:{alignSelf:"flex-end",backgroundColor:"#FFFFFF"},empty:{color:"#B7A7C5",textAlign:"center",padding:18}
});
