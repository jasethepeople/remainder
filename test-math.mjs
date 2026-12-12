import fs from "node:fs";
const src=fs.readFileSync(new URL("./public/app.js",import.meta.url),"utf8");
const i=src.indexOf("function remainingLife("); let d=0,j=src.indexOf("{",i),k=j;
for(;k<src.length;k++){if(src[k]==="{")d++;if(src[k]==="}"){d--;if(!d)break;}}
const remainingLife=eval(`(${src.slice(i,k+1)})`);
const cases=[
 ["US M 40",76.9,40,0],["US M 65",76.9,65,0],["US M 70",76.9,70,0],["US M 80",76.9,80,0],["US M 90",76.9,90,0],
 ["US F 65",81.8,65,0],["JP F 65",87.7,65,0],["JP F 80",87.7,80,0],["NG M 65",54.2,65,0],["NG M 40",54.2,40,0],
 ["US M 90 smoker",76.9,90,-7],["US M 65 smoker",76.9,65,-7],["US M 25 athlete(+1.8)",76.9,25,1.8],
 ["US M 40 worst(-15.8 clamp)",76.9,40,-15.8],["UA M 65",66.9,65,0]];
console.log("case | old e0-age | new conditional");
for(const [n,e0,a,adj] of cases) console.log(`${n} | ${Math.max(0.4,e0+Math.max(-15,Math.min(12,adj))-a).toFixed(1)} | ${remainingLife(e0,a,adj).toFixed(2)}`);
// anchors: UN23/SSA actuals
const anchors=[[76.86,65,18.67],[76.86,80,8.87],[81.85,65,21.22],[87.74,65,24.85],[54.18,65,11.99],[70.52,65,14.76]];
let se=0; for(const [e0,a,act] of anchors){const p=remainingLife(e0,a,0);se+=(p-act)**2;console.log(`anchor e0=${e0} age=${a} model=${p.toFixed(2)} actual=${act} err=${(p-act).toFixed(2)}`);}
console.log("anchor RMSE",Math.sqrt(se/anchors.length).toFixed(2));
if(!(remainingLife(76.9,70,0)>12&&remainingLife(76.9,70,0)<17)) throw new Error("70yo sanity fail");
if(!(remainingLife(76.9,90,-7)>0.4&&remainingLife(76.9,90,-7)<remainingLife(76.9,90,0))) throw new Error("smoker edge fail");
console.log("MATH TESTS PASS");
