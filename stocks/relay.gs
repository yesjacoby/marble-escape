// 내 펀드 데스크 · 국내 시세 중계기 (Google Apps Script)
// 네이버 증권에서 국내 종목·지수 시세를 받아 펀드 데스크 페이지에 넘겨 준다.
// 개인 정보는 다루지 않고, 종목 코드만 받는다.
//
//   ?s=005930,360750      종목 현재가
//   ?i=KOSPI,KOSDAQ       지수
//   ?info=005930          지표·수급·뉴스 (종목 회의용)

const UA = { 'User-Agent': 'Mozilla/5.0' };
const CODE = /^[0-9][0-9A-Z]{5}$/;

function num(s) {
  if (s == null) return null;
  const n = parseFloat(String(s).replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? null : n;
}

function unent(s) {
  return String(s || '').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function fetchAllJson(urls) {
  if (!urls.length) return [];
  const rs = UrlFetchApp.fetchAll(urls.map(u => ({ url: u, headers: UA, muteHttpExceptions: true })));
  return rs.map(r => {
    if (r.getResponseCode() !== 200) return null;
    try { return JSON.parse(r.getContentText()); } catch (e) { return null; }
  });
}

function quote(d) {
  if (!d || d.closePrice == null) return null;
  const c = num(d.closePrice), ch = num(d.compareToPreviousClosePrice) || 0;
  return { c: c, pc: c - ch, name: d.stockName, status: d.marketStatus };
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  let out = {};
  if (p.s) {
    const codes = p.s.split(',').map(x => x.trim().toUpperCase()).filter(x => CODE.test(x)).slice(0, 50);
    const js = fetchAllJson(codes.map(c => 'https://m.stock.naver.com/api/stock/' + c + '/basic'));
    codes.forEach((c, i) => out[c] = quote(js[i]));
  }
  if (p.i) {
    const idx = p.i.split(',').filter(x => /^(KOSPI|KOSDAQ|KPI200)$/.test(x));
    const js = fetchAllJson(idx.map(c => 'https://m.stock.naver.com/api/index/' + c + '/basic'));
    idx.forEach((c, i) => out[c] = quote(js[i]));
  }
  if (p.info && CODE.test(p.info)) {
    const c = p.info;
    const r = fetchAllJson([
      'https://m.stock.naver.com/api/stock/' + c + '/integration',
      'https://m.stock.naver.com/api/news/stock/' + c + '?pageSize=10&page=1'
    ]);
    const it = r[0] || {}, nw = r[1] || [];
    const info = {};
    (it.totalInfos || []).forEach(x => info[x.key || x.code] = x.value);
    const news = [];
    (Array.isArray(nw) ? nw : []).forEach(g => (g.items || []).forEach(n => news.push({
      date: String(n.datetime || '').replace(/^(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3'),
      source: n.officeName, headline: unent(n.title), summary: unent(n.body).slice(0, 300),
      url: 'https://n.news.naver.com/mnews/article/' + n.officeId + '/' + n.articleId
    })));
    out = {
      name: it.stockName, type: it.stockEndType, info: info,
      deals: (it.dealTrendInfos || []).slice(0, 5).map(d => ({
        date: d.bizdate, foreign: d.foreignerPureBuyQuant, institution: d.organPureBuyQuant,
        individual: d.individualPureBuyQuant, foreignHold: d.foreignerHoldRatio, close: d.closePrice
      })),
      consensus: it.consensusInfo || null,
      news: news.slice(0, 10)
    };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
