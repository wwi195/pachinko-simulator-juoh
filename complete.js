'use strict';
// ============================================================
// コンプリート機能（全パチンコ機種共通・2026-12-04）
//
// 判定：差玉（実質の持ち玉 − 投資した玉）の「これまでの最低点」を記録し続け、
//       現在の差玉 − 最低点 ≥ 95,000発 になったら終了（強制退店）。
//       当たりの払い出しを全部足してから判定するので、
//       94,500発で1500当たり(+1400) → 95,900発でコンプリート。
//       RUSHが途切れていてもOK（最低点からの通算）。
//
// 組み込み方（各機種）：
//   1) index.html で script.js より前に <script src="complete.js"></script>
//   2) script.js の最後で
//        Complete.setup({ getDiff: () => 差玉, onRestart: () => resetGame() });
//   3) 玉を使う関数（1回転ぶん引く所）の最後と render() の最後で Complete.update();
//   4) resetGame() の中で Complete.reset();
// ============================================================

const COMPLETE_TARGET = 95000;

// ---- 判定ロジック（テスト可能な純粋部分） ----
function createCompleteTracker(target = COMPLETE_TARGET) {
  let low = null;
  let completed = false;
  return {
    // 現在の差玉を渡す。今回コンプリートに達したら true を返す（1回だけ）
    update(diff) {
      if (completed) return false;
      if (low === null || diff < low) low = diff;
      if (diff - low >= target) {
        completed = true;
        return true;
      }
      return false;
    },
    reset() { low = null; completed = false; },
    get low() { return low; },
    get completed() { return completed; },
  };
}

// ---- 画面（ブラウザのみ） ----
const Complete = (() => {
  const tracker = createCompleteTracker();
  let getDiff = null;
  let onRestart = null;
  let overlay = null;

  function injectStyle() {
    if (document.getElementById('complete-style')) return;
    const st = document.createElement('style');
    st.id = 'complete-style';
    st.textContent = `
#complete-overlay{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;
  align-items:center;justify-content:center;gap:18px;text-align:center;padding:24px;
  background:linear-gradient(120deg,#ff004c,#ff8a00,#ffe600,#00e05a,#00c8ff,#3a3bff,#c400ff,#ff004c);
  background-size:400% 400%;animation:cp-flow 2.2s linear infinite;overflow:hidden;
  font-family:inherit;user-select:none;-webkit-user-select:none;touch-action:none;}
#complete-overlay::before{content:"";position:absolute;inset:-50%;
  background:repeating-conic-gradient(from 0deg,rgba(255,255,255,.28) 0deg 10deg,transparent 10deg 20deg);
  animation:cp-spin 6s linear infinite;pointer-events:none;}
#complete-overlay::after{content:"";position:absolute;inset:0;background:#fff;
  animation:cp-flash 1.2s ease-out forwards;pointer-events:none;}
#complete-overlay>*{position:relative;z-index:1;}
.cp-title{font-size:clamp(40px,12vw,96px);font-weight:900;color:#fff;line-height:1.1;
  -webkit-text-stroke:3px #000;paint-order:stroke fill;
  text-shadow:0 0 18px #fff,0 0 36px #fff,0 6px 0 #000;
  animation:cp-pop .7s cubic-bezier(.2,1.6,.4,1) both,cp-pulse 1s ease-in-out .7s infinite;}
.cp-sub{font-size:clamp(18px,5vw,30px);font-weight:900;color:#fff;-webkit-text-stroke:1.5px #000;
  paint-order:stroke fill;text-shadow:0 3px 0 #000;}
.cp-balls{font-size:clamp(28px,8vw,56px);font-weight:900;color:#fff200;-webkit-text-stroke:2px #000;
  paint-order:stroke fill;text-shadow:0 4px 0 #000;}
.cp-msg{font-size:clamp(15px,4vw,20px);font-weight:bold;color:#fff;background:rgba(0,0,0,.55);
  padding:10px 16px;border-radius:10px;}
.cp-btn{margin-top:8px;font-size:20px;font-weight:900;padding:14px 32px;border-radius:40px;
  border:3px solid #fff;background:#000;color:#fff;cursor:pointer;box-shadow:0 0 20px #fff;}
@keyframes cp-flow{0%{background-position:0% 50%}100%{background-position:100% 50%}}
@keyframes cp-spin{to{transform:rotate(360deg)}}
@keyframes cp-flash{0%{opacity:1}100%{opacity:0}}
@keyframes cp-pop{0%{transform:scale(3);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes cp-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
`;
    document.head.appendChild(st);
  }

  function show(diff) {
    injectStyle();
    const gained = Math.floor(diff - tracker.low);
    overlay = document.createElement('div');
    overlay.id = 'complete-overlay';
    overlay.innerHTML = `
      <div class="cp-title">コンプリート<br>発動！</div>
      <div class="cp-sub">最低点から</div>
      <div class="cp-balls">＋${gained.toLocaleString()}発</div>
      <div class="cp-msg">おめでとうございます！<br>95,000発を出し切りました。本日の遊技は終了です。</div>
      <button class="cp-btn" type="button">最初からやり直す</button>`;
    overlay.querySelector('.cp-btn').addEventListener('click', restart);
    // 下の画面を触れないようにする
    ['click', 'pointerdown', 'touchstart', 'keydown'].forEach(ev =>
      overlay.addEventListener(ev, e => { if (!e.target.closest('.cp-btn')) e.stopPropagation(); }));
    document.body.appendChild(overlay);
    document.addEventListener('keydown', blockKeys, true);
  }

  function blockKeys(e) {
    if (overlay && !(e.target && e.target.closest && e.target.closest('.cp-btn'))) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function hide() {
    if (overlay) overlay.remove();
    overlay = null;
    document.removeEventListener('keydown', blockKeys, true);
  }

  function restart() {
    hide();
    tracker.reset();
    if (onRestart) onRestart();
    tracker.reset();
    update();
  }

  function update() {
    if (!getDiff) return;
    const diff = getDiff();
    if (tracker.update(diff)) show(diff);
  }

  return {
    setup(opts) {
      getDiff = opts.getDiff;
      onRestart = opts.onRestart;
      update();
    },
    update,
    reset() { hide(); tracker.reset(); },
    get completed() { return tracker.completed; },
    tracker,
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { COMPLETE_TARGET, createCompleteTracker };
}
