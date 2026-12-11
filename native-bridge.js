/* Orbit Salvager：iPhone アプリのときだけ働くつなぎ（ブラウザでは何もしない）
   1) ふるえ：navigator.vibrate(ミリ秒) を iPhone の Haptics に（iPhone のブラウザにはふるえがない）
   2) セーブのひかえ：localStorage を Preferences に写し、消えていたらもどす
   3) さわり心地：長押しのメニュー・文字選択・ダブルタップの拡大を止める
   4) ステータスバーをかくす */
(function(){
  var C=window.Capacitor;
  if(!C||!C.isNativePlatform||!C.isNativePlatform())return;
  var P=C.Plugins||{};
  // ---- 2) セーブのひかえ（ゲームが読む前に確かめる）
  var KEY='orbitsalvager.backup.v1',RELOAD='__os_restored';
  function dump(){var o={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k!==RELOAD)o[k]=localStorage.getItem(k)}return o}
  var lastSaved='';
  function backup(){try{if(!P.Preferences)return;var o=dump();if(!Object.keys(o).length)return;var s=JSON.stringify(o);if(s===lastSaved)return;lastSaved=s;P.Preferences.set({key:KEY,value:s})}catch(_){}}
  try{
    var empty=Object.keys(dump()).length===0;
    if(empty&&P.Preferences&&!sessionStorage.getItem(RELOAD)){
      P.Preferences.get({key:KEY}).then(function(r){
        if(!r||!r.value)return;
        var o=JSON.parse(r.value),n=0;for(var k in o){localStorage.setItem(k,o[k]);n++}
        if(n){sessionStorage.setItem(RELOAD,'1');location.reload()}
      }).catch(function(){});
    }
  }catch(_){}
  setInterval(backup,120000);
  document.addEventListener('visibilitychange',function(){if(document.hidden)backup()});
  window.addEventListener('pagehide',backup);
  // ---- 1) ふるえ
  var H=P.Haptics;
  function buzz(ms){
    if(!H)return;
    try{
      if(ms<=0)return;
      if(ms<=12)H.impact({style:'LIGHT'});
      else if(ms<=22)H.impact({style:'MEDIUM'});
      else H.impact({style:'HEAVY'});
    }catch(_){}
  }
  try{
    Object.defineProperty(navigator,'vibrate',{configurable:true,value:function(p){
      if(Array.isArray(p)){var t=0;for(var i=0;i<p.length;i++){if(i%2===0)(function(ms,at){setTimeout(function(){buzz(ms)},at)})(p[i],t);t+=p[i]}}
      else buzz(+p||0);
      return true}});
  }catch(_){}
  // ---- 0) 画面のはしをよける：body をセーフエリアの内がわに縮め、ゲームの台はその中で大きさを決める（make_www.py とセット）
  window.__osSafeBox=true;
  var sa=document.createElement('style');
  sa.textContent='html{background:#050d16!important}'+
    'html body{position:fixed!important;left:var(--os-sal,env(safe-area-inset-left,0px))!important;right:var(--os-sar,env(safe-area-inset-right,0px))!important;'+
    'top:var(--os-sat,env(safe-area-inset-top,0px))!important;bottom:var(--os-sab,env(safe-area-inset-bottom,0px))!important;width:auto!important;height:auto!important}';
  document.documentElement.appendChild(sa);
  // ---- 5) 軽くする（2026-12-11 iPhone 16 Pro で回収中がカクついた）
  //  ・キャンバスの細かさを画面の2倍までに（3倍だと描く点が2.25倍。ドット絵なので見た目はほぼ同じ）
  //  ・絵（data:image）は読みこんだときに先にひらいておく（はじめて描く瞬間に止まらないように）
  try{var rd=window.devicePixelRatio||1;if(rd>2)Object.defineProperty(window,'devicePixelRatio',{configurable:true,get:function(){return 2}})}catch(_){}
  try{
    var d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
    if(d&&d.set)Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,enumerable:d.enumerable,get:d.get,
      set:function(v){d.set.call(this,v);var im=this;if(im.decode)setTimeout(function(){im.decode().catch(function(){})},0)}});
  }catch(_){}
  // ---- 6) 曲（BGM）：<audio> をやめて、ひらいた音のデータを Web Audio で直接鳴らす（2026-12-11）
  //  ゲームは曲ごとに <audio> を2本ずつ作り、createMediaElementSource で音量のつまみにつないでいる。
  //  さらにタップのたびに「まだ鳴らせていない <audio>」を全部ミュートで鳴らしなおす（kick）。
  //  iPhone のアプリではこれが音のブツブツとカクつきのもとになるので、new Audio() をにせものに差しかえる。
  //  にせものが受けるもの：src・muted・play()・pause()・currentTime・duration・paused・onended。
  try{(function(){
    var AC=window.AudioContext||window.webkitAudioContext;if(!AC||!window.fetch)return;
    var bufs={},order=[],KEEP=3;   // ひらいた曲は新しい順に3つまで持つ（1曲 約40〜80MB）
    function raw(src){var c=bufs[src]||(bufs[src]={});if(!c.raw)c.raw=fetch(src).then(function(r){return r.arrayBuffer()});return c.raw}
    function buf(ctx,src){var c=bufs[src]||(bufs[src]={});
      var k=order.indexOf(src);if(k>=0)order.splice(k,1);order.push(src);
      while(order.length>KEEP){var old=order.shift();if(bufs[old])bufs[old].dec=null}
      if(!c.dec)c.dec=raw(src).then(function(ab){return new Promise(function(ok,ng){ctx.decodeAudioData(ab.slice(0),ok,ng)})}).then(function(b){c.dur=b.duration;return b});
      return c.dec}
    function Fake(){this._src='';this._muted=false;this._paused=true;this._off=0;this._t0=0;this._node=null;this._tok=0;this._out=null;this._ctx=null;this.onended=null;this.preload='auto'}
    Fake.prototype={
      setAttribute:function(){},removeAttribute:function(){},addEventListener:function(){},removeEventListener:function(){},load:function(){},
      get src(){return this._src},set src(v){this._src=String(v);try{raw(this._src)}catch(_){}},
      get muted(){return this._muted},set muted(v){this._muted=!!v},
      get paused(){return this._paused},
      get duration(){var c=bufs[this._src];return c&&c.dur?c.dur:NaN},
      get currentTime(){return this._node&&this._ctx?this._off+(this._ctx.currentTime-this._t0):this._off},
      set currentTime(v){v=+v||0;if(this._node){this._halt();this._off=v;this._go()}else this._off=v},
      _halt:function(){this._tok++;var n=this._node;this._node=null;if(n){n.onended=null;try{n.stop()}catch(_){}try{n.disconnect()}catch(_){}}},
      _go:function(){var me=this,ctx=me._ctx,tok=++me._tok;if(!ctx||!me._out)return Promise.resolve();
        return buf(ctx,me._src).then(function(b){if(tok!==me._tok||me._paused)return;
          var n=ctx.createBufferSource();n.buffer=b;n.connect(me._out);if(me._off>=b.duration)me._off=0;
          me._t0=ctx.currentTime;n.start(0,me._off);me._node=n;
          n.onended=function(){if(me._node!==n)return;me._node=null;me._paused=true;me._off=0;if(typeof me.onended==='function'){try{me.onended()}catch(_){}}}})},
      play:function(){
        if(this._muted){this._paused=false;return Promise.resolve()}   // ミュートのためし鳴らしは何もしない
        if(this._node){this._paused=false;return Promise.resolve()}
        this._paused=false;return this._go()},
      pause:function(){if(this._node)this._off=this.currentTime;this._halt();this._paused=true}
    };
    window.Audio=function(){return new Fake()};
    var P=AC.prototype,orig=P.createMediaElementSource;
    P.createMediaElementSource=function(el){
      if(el instanceof Fake){el._ctx=this;el._out=this.createGain();return el._out}
      return orig.apply(this,arguments)};
  })()}catch(_){}
  // ---- 7) 計測の表示：指3本で画面をタップすると右上に出る／消える（コマ数・1コマの計算の長さ・いちばん長い止まり）
  try{(function(){
    var on=false,box=null,n=0,js=0,worst=0,last=0,t0=0,jmax=0;
    var raf=window.requestAnimationFrame;
    window.requestAnimationFrame=function(cb){return raf.call(window,function(t){if(!on)return cb(t);var a=performance.now();try{return cb(t)}finally{var d=performance.now()-a;js+=d;if(d>jmax)jmax=d}})};
    function loop(t){if(!on)return;if(last){var g=t-last;if(g>worst)worst=g}last=t;n++;
      if(t-t0>=1000){box.textContent=n+'fps  js '+(js/Math.max(1,n)).toFixed(1)+'ms(max '+jmax.toFixed(0)+')  gap '+worst.toFixed(0)+'ms  x'+(window.devicePixelRatio||1);n=0;js=0;worst=0;jmax=0;t0=t}
      raf.call(window,loop)}
    document.addEventListener('touchstart',function(e){if(e.touches.length!==3)return;on=!on;
      if(on){box=document.createElement('div');box.style.cssText='position:fixed;right:4px;top:calc(env(safe-area-inset-top,0px) + 2px);z-index:2147483647;font:11px monospace;color:#8ff3ff;background:rgba(0,0,0,.6);padding:2px 5px;pointer-events:none';document.documentElement.appendChild(box);last=0;t0=performance.now();raf.call(window,loop)}
      else if(box){box.remove();box=null}},true);
  })()}catch(_){}
  // ---- 3) さわり心地
  var st=document.createElement('style');
  st.textContent='*{-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}html,body{-webkit-user-select:none;user-select:none;-webkit-text-size-adjust:100%}input,textarea{-webkit-user-select:text;user-select:text}';
  document.documentElement.appendChild(st);
  ['gesturestart','gesturechange','gestureend'].forEach(function(t){document.addEventListener(t,function(e){e.preventDefault()},{passive:false})});
  var lastEnd=0;
  document.addEventListener('touchend',function(e){var n=Date.now();if(n-lastEnd<300&&e.cancelable&&!/^(INPUT|TEXTAREA|BUTTON|A)$/.test((e.target&&e.target.tagName)||''))e.preventDefault();lastEnd=n},{passive:false});
  document.addEventListener('contextmenu',function(e){e.preventDefault()});
  // ---- 4) ステータスバー
  try{P.StatusBar&&P.StatusBar.hide()}catch(_){}
})();
