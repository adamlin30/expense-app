/* 記帳面板的簡易計算機：支援 + − × ÷（先乘除後加減，無括號）；自行解析，不使用 eval */
(function () {
  const App = window.App;
  const SYMBOLS = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  const MAX_LENGTH = 24;

  const isOperator = c => c in SYMBOLS;
  const hasOperator = expr => /[+\-*/]/.test(expr);
  const label = key => SYMBOLS[key] || key;
  const display = expr => expr.replace(/[+\-*/]/g, c => SYMBOLS[c]);

  // 回傳運算結果（四捨五入到小數 2 位）；算式不完整或除以 0 時回傳 NaN。結尾多餘的運算符會先忽略
  function evaluate(raw) {
    const expr = raw.replace(/[+\-*/]+$/, '');
    if (!expr) return NaN;
    const tokens = expr.match(/\d+\.?\d*|[+\-*/]/g) || [];
    if (tokens.join('') !== expr) return NaN;
    let i = 0;
    const number = () => { const v = parseFloat(tokens[i++]); return Number.isFinite(v) ? v : NaN; };
    const term = () => {
      let v = number();
      while (tokens[i] === '*' || tokens[i] === '/') {
        const op = tokens[i++], r = number();
        v = op === '*' ? v * r : (r === 0 ? NaN : v / r);
      }
      return v;
    };
    const sum = () => {
      let v = term();
      while (tokens[i] === '+' || tokens[i] === '-') {
        const op = tokens[i++], r = term();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    };
    const result = sum();
    return i === tokens.length ? Math.round(result * 100) / 100 : NaN;
  }

  // 按下一個鍵之後的新算式
  function press(expr, key) {
    if (key === '⌫') return expr.slice(0, -1);
    if (isOperator(key)) {
      if (!expr) return expr;                                  // 開頭不能是運算符
      return isOperator(expr.slice(-1)) ? expr.slice(0, -1) + key : expr + key; // 連按運算符 = 改用最後按的
    }
    if (expr.length >= MAX_LENGTH) return expr;
    const current = expr.split(/[+\-*/]/).pop();               // 目前正在輸入的那個數字
    if (key === '.') return current.includes('.') ? expr : expr + (current === '' ? '0.' : '.');
    if (current === '0') return expr.slice(0, -1) + (key === '00' ? '0' : key); // 避免 05、00
    if (current === '' && key === '00') return expr + '0';
    return expr + key;
  }

  App.calc = { evaluate, press, hasOperator, isOperator, label, display };
})();
