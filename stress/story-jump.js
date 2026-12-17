
/* ===== 시나리오 패널: 단계를 누르면 그 지점으로 바로 이동 =====
   공통 부분(아래 forEach: 클릭·키보드 연결)은 모든 프로토타입이 같고, JUMP[i]만 시나리오마다 다르다.
   클릭하면 reset()으로 처음 상태를 만든 뒤 JUMP[i]가 그 단계에 필요한 상태만 세팅하고 화면을 연다.
   (이 파일의 JUMP는 4번째 시나리오 boda-stress 기준) */
const toScr=id=>{busy=false;go(id,{type:'tab',root:true});};
const JUMP=[
  ()=>{},                                                                   // 1 잠금화면: reset()만
  ()=>{ $('#lStack').innerHTML='<div class="nb old">'+nbHTML('19:48',MAIL[0],MAIL[1],MAIL_IC)+'</div>'; lockStage(2); }, // 2 BODA 알림
  ()=>{ lRun++; lStage=3; toScr('voice'); },                                // 3 대화하기(음성)
  ()=>{ lRun++; lStage=3; vRun++; vDone=true; toScr('voice'); setTimeout(()=>go('chat'),60); }, // 4 오늘의 대화
  ()=>{ lRun++; lStage=3; vRun++; vDone=true; chatStarted=true; emoPick=SCRIPT[2].ask.opts[1]; toScr('capsule'); }, // 5 오늘의 스톤
  ()=>{ lRun++; lStage=3; vRun++; vDone=true; chatStarted=true; emoPick=SCRIPT[2].ask.opts[1]; markDone(); toScr('trend'); } // 6 트렌드
];
$$('#stSteps li').forEach((li,i)=>{li.setAttribute('role','button');li.tabIndex=0;
  const jump=()=>{ reset(); JUMP[i]&&JUMP[i](); };
  li.onclick=jump; li.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();jump();}};
});
/* 함께 넣을 CSS: #story li{cursor:pointer} · #story li:not(.on):hover{background:#1e1e24} */
