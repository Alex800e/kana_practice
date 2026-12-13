/**
 * billing.js
 * 課金・ロック解除ロジック（Web/note販売版 & 将来のCapacitor Google Play課金対応設計）
 *
 * 将来 Capacitor（Android / Google Play課金）へ移行する際は、
 * startPurchaseFlow() / restorePurchases() 内の分岐を切り替えるだけで
 * index.html 側のコードを変更せずに展開できます。
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "kana_practice_unlocked";
  const PASSCODE = "kana300";
  const NOTE_PURCHASE_URL = "https://note.com/";

  // 無料エリア：ひらがな・清音の「あ行・か行（あ〜こ）」のみ
  const FREE_HIRAGANA_SEION_CHARS = new Set([
    "あ", "い", "う", "え", "お",
    "か", "き", "く", "け", "こ"
  ]);

  const unlockListeners = [];
  let modalInjected = false;

  /**
   * 現在のアンロック状態を取得
   */
  function isUnlocked() {
    try {
      return global.localStorage.getItem(STORAGE_KEY) === "true";
    } catch (e) {
      return false;
    }
  }

  /**
   * 指定の文字が利用可能か判定
   */
  function isCharAccessible(script, cat, char) {
    if (isUnlocked()) return true;
    return script === "hiragana" && cat === "seion" && FREE_HIRAGANA_SEION_CHARS.has(char);
  }

  /**
   * メニューカード（カテゴリ全体）が無料開始可能か判定
   * ひらがな清音のみ「あ〜こ」が無料なので開始可能
   */
  function isCategoryStartable(script, cat) {
    if (isUnlocked()) return true;
    return script === "hiragana" && cat === "seion";
  }

  /**
   * ランダムテストが利用可能か判定（有料限定）
   */
  function isTestAccessible() {
    return isUnlocked();
  }

  /**
   * 将来のCapacitorネイティブ環境判定用フック
   */
  function isCapacitorNative() {
    return Boolean(
      global.Capacitor &&
      typeof global.Capacitor.isNativePlatform === "function" &&
      global.Capacitor.isNativePlatform()
    );
  }

  /**
   * アンロック状態変更時のリスナー登録
   */
  function onUnlock(callback) {
    if (typeof callback === "function") {
      unlockListeners.push(callback);
    }
  }

  function notifyUnlockListeners() {
    unlockListeners.forEach(fn => {
      try {
        fn();
      } catch (e) {}
    });
  }

  /**
   * 完全版をロック解除する
   */
  function unlockFullVersion() {
    try {
      global.localStorage.setItem(STORAGE_KEY, "true");
    } catch (e) {}
    closePurchaseModal();
    notifyUnlockListeners();
    showUnlockToast();
  }

  /**
   * 購入案内モーダルのCSS・HTMLを一度だけ注入
   */
  function ensureModalInjected() {
    if (modalInjected) return;
    modalInjected = true;

    const style = document.createElement("style");
    style.id = "billingModalStyles";
    style.textContent = `
      .billing-backdrop {
        position: fixed;
        inset: 0;
        z-index: 500;
        background: rgba(44, 34, 28, 0.55);
        backdrop-filter: blur(3px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        animation: billingFadeIn 0.18s ease-out;
      }
      .billing-backdrop.open {
        display: flex;
      }
      @keyframes billingFadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .billing-modal {
        background: #fffdf9;
        border: 3px solid #ffb38a;
        border-radius: 22px;
        width: 100%;
        max-width: 420px;
        padding: 22px 20px 18px;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.22);
        text-align: center;
        color: #333;
        font-family: "Hiragino Maru Gothic ProN", "Rounded Mplus 1c", "Yu Gothic", "Meiryo", sans-serif;
        max-height: 92vh;
        overflow-y: auto;
      }
      .billing-modal-title {
        margin: 0 0 10px;
        font-size: 1.15rem;
        line-height: 1.5;
        color: #d9532f;
      }
      .billing-modal-desc {
        margin: 0 0 16px;
        font-size: 0.92rem;
        line-height: 1.6;
        color: #555;
        background: #fff6ee;
        border: 1px solid #f5dfc9;
        border-radius: 12px;
        padding: 10px 12px;
      }
      .billing-note-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        text-decoration: none;
        background: linear-gradient(135deg, #2ecc71, #27ae60);
        color: #fff;
        font-weight: bold;
        font-size: 1rem;
        padding: 13px 16px;
        border-radius: 14px;
        box-shadow: 0 4px 0 #1e874b;
        transition: transform 0.1s;
        box-sizing: border-box;
      }
      .billing-note-btn:active {
        transform: translateY(2px);
        box-shadow: 0 2px 0 #1e874b;
      }
      .billing-divider {
        margin: 16px 0 12px;
        border: none;
        border-top: 1px dashed #e0d3c5;
      }
      .billing-pass-label {
        margin: 0 0 8px;
        font-size: 0.86rem;
        font-weight: bold;
        color: #555;
      }
      .billing-pass-row {
        display: flex;
        gap: 8px;
        align-items: stretch;
      }
      .billing-pass-input {
        flex: 1;
        min-width: 0;
        padding: 10px 12px;
        border: 2px solid #dfd3c6;
        border-radius: 12px;
        font-size: 0.95rem;
        font-family: inherit;
        background: #fff;
        color: #333;
      }
      .billing-pass-input:focus {
        outline: none;
        border-color: #ff7b54;
      }
      .billing-unlock-btn {
        border: none;
        background: #ff7b54;
        color: #fff;
        border-radius: 12px;
        padding: 10px 16px;
        font-size: 0.92rem;
        font-weight: bold;
        cursor: pointer;
        box-shadow: 0 3px 0 #e66039;
        white-space: nowrap;
      }
      .billing-unlock-btn:active {
        transform: translateY(2px);
        box-shadow: 0 1px 0 #e66039;
      }
      .billing-pass-error {
        margin: 8px 0 0;
        font-size: 0.82rem;
        font-weight: bold;
        color: #d93025;
        min-height: 1.2em;
      }
      .billing-close-btn {
        margin-top: 10px;
        border: 1px solid #d5cbc0;
        background: #f3efe9;
        color: #555;
        border-radius: 20px;
        padding: 8px 28px;
        font-size: 0.9rem;
        font-weight: bold;
        cursor: pointer;
      }
      .billing-toast {
        position: fixed;
        left: 50%;
        bottom: 24px;
        transform: translateX(-50%) translateY(20px);
        z-index: 600;
        background: #27ae60;
        color: #fff;
        padding: 12px 20px;
        border-radius: 30px;
        font-size: 0.94rem;
        font-weight: bold;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.25s, transform 0.25s;
        white-space: nowrap;
        max-width: 92vw;
        text-align: center;
      }
      .billing-toast.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
    `;
    document.head.appendChild(style);

    const backdrop = document.createElement("div");
    backdrop.id = "billingModalBackdrop";
    backdrop.className = "billing-backdrop";
    backdrop.innerHTML = `
      <div class="billing-modal" role="dialog" aria-modal="true" aria-labelledby="billingModalTitle">
        <h2 class="billing-modal-title" id="billingModalTitle">
          🔒 ここから<ruby>先<rt>さき</rt></ruby>は<ruby>完全版<rt>かんぜんばん</rt></ruby>（300<ruby>円<rt>えん</rt></ruby>）で<ruby>遊<rt>あそ</rt></ruby>べます！
        </h2>
        <p class="billing-modal-desc">
          「ひらがな・カタカナ<ruby>全<rt>ぜん</rt></ruby>208<ruby>文字<rt>もじ</rt></ruby>」と「ランダムテスト」がすべて<ruby>解放<rt>かいほう</rt></ruby>されます。
        </p>
        <a class="billing-note-btn" href="${NOTE_PURCHASE_URL}" target="_blank" rel="noopener noreferrer">
          🛒 noteで<ruby>完全版<rt>かんぜんばん</rt></ruby>を<ruby>購入<rt>こうにゅう</rt></ruby>する（300<ruby>円<rt>えん</rt></ruby>）
        </a>
        <hr class="billing-divider">
        <p class="billing-pass-label">
          すでに<ruby>購入済<rt>こうにゅうず</rt></ruby>みの<ruby>方<rt>かた</rt></ruby>は<ruby>合言葉<rt>あいことば</rt></ruby>を<ruby>入力<rt>にゅうりょく</rt></ruby>
        </p>
        <div class="billing-pass-row">
          <input type="text" class="billing-pass-input" id="billingPasscodeInput" placeholder="合言葉を入力" autocomplete="off">
          <button type="button" class="billing-unlock-btn" id="billingUnlockBtn"><ruby>解除<rt>かいじょ</rt></ruby></button>
        </div>
        <p class="billing-pass-error" id="billingPassError" role="alert"></p>
        <button type="button" class="billing-close-btn" id="billingCloseBtn">もどる</button>
      </div>
    `;

    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) closePurchaseModal();
    });

    document.body.appendChild(backdrop);

    const inputEl = document.getElementById("billingPasscodeInput");
    const unlockBtn = document.getElementById("billingUnlockBtn");
    const closeBtn = document.getElementById("billingCloseBtn");

    unlockBtn.addEventListener("click", handlePasscodeSubmit);
    closeBtn.addEventListener("click", closePurchaseModal);
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        handlePasscodeSubmit();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && backdrop.classList.contains("open")) {
        closePurchaseModal();
      }
    });
  }

  function handlePasscodeSubmit() {
    const inputEl = document.getElementById("billingPasscodeInput");
    const errEl = document.getElementById("billingPassError");
    if (!inputEl) return;

    const val = inputEl.value.trim();
    if (val === PASSCODE) {
      if (errEl) errEl.textContent = "";
      unlockFullVersion();
    } else {
      if (errEl) {
        errEl.innerHTML = "<ruby>合言葉<rt>あいことば</rt></ruby>がちがうようです。もう<ruby>一度<rt>いちど</rt></ruby>ご<ruby>確認<rt>かくにん</rt></ruby>ください。";
      }
      inputEl.focus();
      inputEl.select();
    }
  }

  function closePurchaseModal() {
    const backdrop = document.getElementById("billingModalBackdrop");
    if (backdrop) backdrop.classList.remove("open");
  }

  function showUnlockToast() {
    let toast = document.getElementById("billingUnlockToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "billingUnlockToast";
      toast.className = "billing-toast";
      document.body.appendChild(toast);
    }
    toast.innerHTML = "🎉 <ruby>完全版<rt>かんぜんばん</rt></ruby>が<ruby>解放<rt>かいほう</rt></ruby>されました！";
    toast.classList.add("show");
    setTimeout(function () {
      toast.classList.remove("show");
    }, 3200);
  }

  /**
   * 購入フローを開始する（有料エリアクリック時に呼び出す）
   */
  function startPurchaseFlow() {
    if (isUnlocked()) return;

    // 将来 Capacitor（Google Play課金）で実装する場合の分岐ポイント
    if (isCapacitorNative()) {
      // TODO: Google Play Billing プラグイン呼び出し後に unlockFullVersion() を実行
    }

    ensureModalInjected();
    const backdrop = document.getElementById("billingModalBackdrop");
    const inputEl = document.getElementById("billingPasscodeInput");
    const errEl = document.getElementById("billingPassError");
    if (inputEl) inputEl.value = "";
    if (errEl) errEl.textContent = "";
    if (backdrop) backdrop.classList.add("open");
  }

  const Billing = {
    STORAGE_KEY,
    PASSCODE,
    NOTE_PURCHASE_URL,
    FREE_HIRAGANA_SEION_CHARS,
    isUnlocked,
    isCharAccessible,
    isCategoryStartable,
    isTestAccessible,
    startPurchaseFlow,
    unlockFullVersion,
    closePurchaseModal,
    onUnlock
  };

  global.Billing = Billing;
  global.startPurchaseFlow = startPurchaseFlow;
  global.unlockFullVersion = unlockFullVersion;
})(window);
