// ---------- everything that is special about one pet on the island and in the controls. The pets themselves come from the engine
// (src/creature_roster.hpp). One that has no entry here works all the same: it gets OTHER, and the controls take the colour of its coat.
//   says      one short line about it
//   bed       moon, pillow or basket (BEDS in home.html)
//   pace fast how quick it walks and runs         keen       how often it goes after the yarn, 0 to 1
//   likesHome how often it picks its own bed      stay       seconds it stays: in bed from, to, elsewhere from, to
//   slow      seconds it thinks before it plays   hits kick  how often and how hard it plays with the yarn
//   hurry     how it runs to food                 scratches  how long it scratches a tower
//   heavy     true: both paws at once             lazy       {sees, tires}: only a feather this near is worth it, and only so often
//   rested    so long it has been in bed already when the page opens
//   moves     what it does with each move of the mouse (the keys are in MOVES in ui.js)
//   theme     the colours of the controls         face       its face on the long cat: front, open and shut eyes, tail
//   The colours of a creature that comes in several are in its recipe, not here. VOID EATER and Miko have one look each, for good.
const OTHER={says:"New here, and already at home.",bed:"basket",pace:42,fast:150,keen:.7,likesHome:.45,stay:[60,130,15,45],slow:.25,hits:[1,3],kick:[140,200],hurry:1,scratches:5,heavy:false,lazy:null,rested:0,atHome:"Resting at home",
  moves:{click:"One quick tap.",right:"The other paw.",scroll:"Ducks down and rides along.",drag:"Holds on and pulls it along.",wait:"Looks up at three dots.",shake:"Shakes from head to tail."}};
const PETS={
 void_eater:{says:"Swallows the void, and whatever you put away.",bed:"moon",pace:46,fast:205,keen:1,likesHome:.4,stay:[60,110,25,60],slow:0,hits:[2,4],kick:[170,250],hurry:.8,scratches:7,
  moves:{click:"One quick swat.",right:"The other paw.",scroll:"Jumps up and rides along as a loaf.",drag:"Takes hold and pulls it with him.",wait:"His eyes turn into loading rings.",shake:"Melts into the void and comes back."},
  theme:{skin:"#060509",soft:"#221F30",softer:"#322E45",text:"#fff",dim:"#C6C2D6",ring:"#fff",on:"#fff",onText:"#060509",gold:"#F8CB62",line:"#6D6980",rim:"#060509",hover:1.18},
  face:{front:"",tail:"",
   open:'<circle cx="45" cy="63" r="12.500" fill="#fff"/><circle cx="87" cy="63" r="12.500" fill="#fff"/><g class="pupil"><circle cx="45" cy="63" r="8.300" fill="#060509"/><circle cx="87" cy="63" r="8.300" fill="#060509"/><circle cx="42.200" cy="60" r="2.400" fill="#fff"/><circle cx="84.200" cy="60" r="2.400" fill="#fff"/></g>',
   shut:'<path stroke="#fff" d="M34 67C36 55 54 55 56 67M76 67C78 55 96 55 98 67"/>'}},
 miko:{says:"A big sleepy kitty. Everything can wait.",bed:"pillow",pace:38,fast:96,keen:.4,likesHome:.55,stay:[80,170,9,30],slow:.6,hits:[1,1],kick:[120,120],hurry:1.25,scratches:4,heavy:true,lazy:{sees:[95,230],tires:5},rested:95,atHome:"Asleep in bed",
  moves:{click:"One heavy paw.",right:"The other heavy paw.",scroll:"Scrolls along with one lazy paw.",drag:"Puts the head down and pushes.",wait:"Makes biscuits until it is done.",shake:"Wakes up, stretches and yawns."},
  theme:{skin:"#FDF9F1",soft:"#F3E9DC",softer:"#E8DACA",text:"#41332F",dim:"#75645C",ring:"#A89B92",on:"#41332F",onText:"#FDF9F1",gold:"#B4603F",line:"#B9ACA2",rim:"#CBBDB1",hover:.95},
  face:{tail:'stroke="#A89B92" style="stroke-linecap:butt" stroke-dasharray="9 11" stroke-dashoffset="-38"',
   front:'<path d="M22 30C20 14 21 5 25 3C31 4 43 12 50 20C38 22 28 25 22 30Z" fill="#A89B92"/><path d="M110 30C112 14 111 5 107 3C101 4 89 12 82 20C94 22 104 25 110 30Z" fill="#A89B92"/><path d="M27 25C26 17 27 12 29 10C33 11 39 15 43 19C36 20 31 22 27 25Z" fill="#F2A99B"/><path d="M105 25C106 17 105 12 103 10C99 11 93 15 89 19C96 20 101 22 105 25Z" fill="#F2A99B"/><g fill="none" stroke="#C9BDB3" stroke-width="4" stroke-linecap="round"><path d="M66 23v13M55 26v8M77 26v8"/></g><path d="M62.500 74h7l-3.500 3.600z" fill="#E58C84" stroke="#E58C84" stroke-width="2" stroke-linejoin="round"/><path d="M60 82c2 2.600 5 2 6-.6c1 2.600 4 3.200 6 .6" fill="none" stroke="#6B544C" stroke-width="2" stroke-linecap="round"/><ellipse cx="33" cy="78" rx="6" ry="3.600" fill="#F8CDBF"/><ellipse cx="99" cy="78" rx="6" ry="3.600" fill="#F8CDBF"/>',
   open:'<g class="pupil"><circle cx="45" cy="64" r="9.800" fill="#41332F"/><circle cx="87" cy="64" r="9.800" fill="#41332F"/><circle cx="41.800" cy="62.500" r="3" fill="#fff"/><circle cx="83.800" cy="62.500" r="3" fill="#fff"/><circle cx="48" cy="68" r="1.500" fill="#fff"/><circle cx="90" cy="68" r="1.500" fill="#fff"/></g><path d="M33 60C33 46 57 46 57 60C50 54 40 54 33 60Z M75 60C75 46 99 46 99 60C92 54 82 54 75 60Z" fill="#FDF9F1"/><path d="M34.500 60C39 54.500 51 54.500 55.500 60M76.500 60C81 54.500 93 54.500 97.500 60" fill="none" stroke="#41332F" stroke-width="2.200" stroke-linecap="round"/>',
   shut:'<path stroke="#41332F" stroke-width="3.400" d="M35 66C38 57 52 57 55 66M77 66C80 57 94 57 97 66"/>'}}};

// ---- the lists the engine has: who there is, and what there is to wear
let ROSTER=[],WARDROBE=[];
const words=at=>{const b=new Uint8Array(wasm.memory.buffer);let e=at;while(b[e])e++;return new TextDecoder().decode(b.slice(at,e)).trim().split("\n").map(l=>l.split("|"))};
function meet(){ROSTER=words(wasm.roster()).map(([key,name,c],n)=>({...OTHER,...PETS[key],moves:{...OTHER.moves,...PETS[key]?.moves},key,name,n,colours:c?c.split(",").map(q=>{const [key,name,hex]=q.split(":");return {key,name,hex:"#"+hex}}):[]}));
  WARDROBE=words(wasm.wardrobe()).map(([key,name,place],n)=>({key,name,place,n}))}
const kindOf=key=>ROSTER.find(k=>k.key===key)||ROSTER[0],on=key=>pets.find(p=>p.key===key);
// what it has on, from the settings: SET.wear={fox:{neck:"bell",head:"crown"}}, SET.colour={fox:"snow"}
const wears=k=>["neck","head","face"].map(q=>{const a=WARDROBE.find(a=>a.key===SET.wear[k.key]?.[q]);return a&&a.place===q?a.n:-1}),dyed=k=>Math.max(0,k.colours.findIndex(c=>c.key===SET.colour[k.key]));
const puts=(slot,k)=>wasm.dress(slot,...wears(k),dyed(k));

// ---- who lives on the island. HOMES are the three places; whoever moves in brings a bed
const BEDSIZE={moon:{bed:0,r:104,room:100,high:13},pillow:{bed:1,r:88,room:84,high:13},basket:{bed:2,r:84,room:80,high:12}};
const own=(h,key)=>{h.who=key;Object.assign(h,BEDSIZE[key?kindOf(key).bed:"basket"])};
const between=([a,b])=>mix(a,b,Math.random()),count=([a,b])=>a+(Math.random()*(b-a+1)|0);
const resident=(h,rested=0)=>{const k=kindOf(h.who),[a,b,c,d]=k.stay;return {i:HOMES.indexOf(h),key:k.key,k,kind:k.n,home:h,pace:k.pace,fast:k.fast,keen:k.keen,likesHome:k.likesHome,stay:q=>q?mix(a,b,Math.random()):mix(c,d,Math.random()),rested,x:-20,z:190}};
function people(){const l=(HOME.who||ROSTER.map(k=>k.key).slice(0,2)).map(k=>ROSTER.some(q=>q.key===k)?k:null);if(!l.some(Boolean))l[0]=ROSTER[0].key;HOMES.forEach((h,i)=>own(h,l[i]||null));pets.length=0;for(const h of HOMES)if(h.who)pets.push(resident(h,kindOf(h.who).rested))}
// A bigger bed may not fit where the free one stood: then it looks for another place, and if there is none it stays a basket.
function moveIn(key){const h=HOMES.find(h=>!h.who);if(on(key))return on(key);if(!h)return null;const was={x:h.x,z:h.z};own(h,key);if(!fits(h,h.x,h.z)){h.set=false;if(!anywhere(h,Math.random)){Object.assign(h,was,BEDSIZE.basket);h.set=true}}
  after(h);for(const q of SPOTS)q.face=q.open;const p=resident(h);enters(p);pets.push(p);save();return p}
function moveOut(key){const p=on(key);if(!p||pets.length<2)return false;stopFeed(p);stopActs(p);pets.splice(pets.indexOf(p),1);own(p.home,null);for(const f of [...FOOD,...ITEMS,...(hand?[hand]:[])])if(f.by===p)f.by=null;after(p.home);save();return true}
