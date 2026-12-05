// room-code.js — 房间码输入与复制。
//
// 手机中文输入法（26 键）在组合期间会把拼音留在 input.value 里。此时如果
// 立刻改写 value（过滤、大写都会改），输入法的候选和光标就会被打断，表现为
// 丢字、重复、光标乱跳甚至根本输不进去。所以组合期间一律不动，等
// compositionend 后再统一清洗成「4 位大写字母/数字」。
(function () {
  'use strict';

  var DEFAULT_LENGTH = 4;
  var DISALLOWED = /[^0-9a-z]/gi;

  function normalize(value, maxLength) {
    var limit = maxLength > 0 ? maxLength : DEFAULT_LENGTH;
    var text = value == null ? '' : String(value);
    if (text.normalize) text = text.normalize('NFKC'); // 全角 ｋ／７ → 半角
    return text.replace(DISALLOWED, '').toUpperCase().slice(0, limit);
  }

  function bind(input, maxLength) {
    if (!input) return;

    var limit = maxLength > 0 ? maxLength : DEFAULT_LENGTH;
    var composing = false;

    function clean() {
      var next = normalize(input.value, limit);
      if (input.value !== next) input.value = next;
    }

    input.addEventListener('compositionstart', function () {
      composing = true;
    });

    input.addEventListener('compositionend', function () {
      composing = false;
      clean();
    });

    input.addEventListener('input', function (event) {
      // 部分输入法不派发 composition 事件，只能看 input 事件里的组合标记。
      if (composing || (event && (event.isComposing || event.inputType === 'insertCompositionText'))) {
        return;
      }
      clean();
    });

    input.addEventListener('change', function () {
      if (!composing) clean();
    });

    input.addEventListener('blur', function () {
      composing = false;
      clean();
    });
  }

  // 非安全上下文（例如手机通过局域网 HTTP 打开）没有 Clipboard API，
  // 这里用离屏 textarea + execCommand 兜底。
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      area.style.top = '0';
      area.style.opacity = '0';
      document.body.appendChild(area);

      var ok = false;
      try {
        area.focus();
        area.select();
        area.setSelectionRange(0, area.value.length);
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      document.body.removeChild(area);

      if (ok) resolve();
      else reject(new Error('copy failed'));
    });
  }

  function copy(text) {
    var value = text == null ? '' : String(text);
    if (!value) return Promise.reject(new Error('empty'));

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        return Promise.resolve(navigator.clipboard.writeText(value)).catch(function () {
          return legacyCopy(value);
        });
      } catch (e) {
        return legacyCopy(value);
      }
    }
    return legacyCopy(value);
  }

  window.RoomCode = { normalize: normalize, bind: bind, copy: copy };
})();
