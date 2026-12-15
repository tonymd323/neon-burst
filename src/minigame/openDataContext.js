/* WeChat Minigame Open Data Context: renders friend rankings onto sharedCanvas (zero external network). */
const sharedCanvas = wx.getSharedCanvas();
const ctx = sharedCanvas.getContext('2d');

const avatarCache = Object.create(null);
let requestId = 0;

function parseRecord(kvList, key, ruleset, seasonId, mode) {
  if (!Array.isArray(kvList)) return { score: 0, wave: 0 };
  for (let i = 0; i < kvList.length; i++) {
    const item = kvList[i];
    if (!item || item.key !== key || !item.value) continue;
    try {
      const parsed = JSON.parse(item.value);
      if (parsed.ruleset !== ruleset || parsed.seasonId !== seasonId) break;
      const score = Number(parsed && parsed.wxgame ? parsed.wxgame.score : parsed.score) || 0;
      const wave = Number(parsed && parsed.wave) || 0;
      if (mode === 'protocol') {
        if (parsed.cleared !== true || wave !== 15 || !Number.isSafeInteger(parsed.wxgame.score) || score < 0 ||
            !Number.isInteger(parsed.health) || parsed.health <= 0 || !Number.isInteger(parsed.turns) ||
            parsed.turns < 1 || !Number.isFinite(parsed.points)) break;
        return { score, wave, health: parsed.health, turns: parsed.turns, points: parsed.points };
      }
      return { score: Math.max(0, Math.floor(score)), wave: Math.max(0, Math.floor(wave)) };
    } catch (_e) {
      return { score: 0, wave: 0 };
    }
  }
  return { score: 0, wave: 0 };
}

function drawRoundedRect(x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function formatScore(n) {
  const v = Math.max(0, Math.floor(n));
  if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 100000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(v);
}

function fitText(text, maxWidth) {
  if (!text || ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellW = ctx.measureText(ellipsis).width;
  let out = '';
  for (const ch of Array.from(text)) {
    if (ctx.measureText(out + ch).width + ellW > maxWidth) break;
    out += ch;
  }
  return out ? out + ellipsis : ellipsis;
}

function drawStatus(text, width, height) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#9cb0d8';
  ctx.font = '700 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxW = Math.max(180, width - 64);
  if (ctx.measureText(text).width <= maxW) {
    ctx.fillText(text, width * 0.5, height * 0.45);
    return;
  }
  const lines = [];
  let line = '';
  for (const ch of Array.from(text)) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const lineH = 36;
  const startY = height * 0.45 - ((lines.length - 1) * lineH) * 0.5;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], width * 0.5, startY + i * lineH);
  }
}

function renderList(entries, width, height, request) {
  if (request !== requestId) return;
  ctx.clearRect(0, 0, width, height);
  if (!entries.length) {
    drawStatus('暂无好友战绩，快去完成一局吧！', width, height);
    return;
  }

  const rowH = 88;
  const gap = 14;
  const padX = 8;
  const rowW = width - padX * 2;
  const maxRows = Math.min(entries.length, Math.max(1, Math.floor(height / (rowH + gap))));

  for (let i = 0; i < maxRows; i++) {
    const item = entries[i];
    const y = i * (rowH + gap);

    drawRoundedRect(padX, y, rowW, rowH, 18);
    ctx.fillStyle = i === 0 ? 'rgba(255, 234, 40, 0.14)' : 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = i === 0 ? '#ffea28' : 'rgba(120, 150, 210, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rank number
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = i === 0 ? '#ffea28' : i === 1 ? '#d8e6ff' : i === 2 ? '#ffb870' : '#8ea3cc';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('#' + (i + 1), padX + 38, y + rowH * 0.5);

    // Avatar
    const avX = padX + 74;
    const avY = y + 16;
    const avSize = 56;
    drawRoundedRect(avX, avY, avSize, avSize, 14);
    ctx.fillStyle = '#1b2444';
    ctx.fill();

    if (item.avatarUrl) {
      let img = avatarCache[item.avatarUrl];
      if (!img) {
        img = wx.createImage();
        img.onload = () => renderList(entries, width, height, request);
        img.src = item.avatarUrl;
        avatarCache[item.avatarUrl] = img;
      }
      if (img && img.width > 0) {
        ctx.save();
        drawRoundedRect(avX, avY, avSize, avSize, 14);
        ctx.clip();
        ctx.drawImage(img, avX, avY, avSize, avSize);
        ctx.restore();
      }
    }

    // Score (measure & draw first so nickname uses exact available width)
    const scoreStr = item.heat ? item.score + ' 热' : formatScore(item.score);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7bf5ff';
    ctx.font = '900 30px sans-serif';
    const scoreW = ctx.measureText(scoreStr).width;
    ctx.fillText(scoreStr, padX + rowW - 20, y + rowH * 0.5);

    // Nickname & wave
    const nameX = avX + avSize + 18;
    const maxNameW = Math.max(100, padX + rowW - 20 - scoreW - 16 - nameX);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px sans-serif';
    const rawName = item.nickname || '微信好友';
    const nick = fitText(rawName, maxNameW);
    ctx.fillText(nick, nameX, y + 32);

    ctx.fillStyle = '#9bb0d8';
    ctx.font = '700 20px sans-serif';
    const detail = item.heat
      ? formatScore(item.points) + '分 · 剩' + item.health + '血 · ' + item.turns + '发'
      : item.wave > 0 ? '抵达第 ' + item.wave + ' 波' : '霓虹玩家';
    ctx.fillText(fitText(detail, maxNameW), nameX, y + 64);
  }
}

wx.onMessage((msg) => {
  if (!msg || !['render_status', 'render_friends', 'rank_stop'].includes(msg.type)) return;
  const request = ++requestId;
  const width = msg.width || sharedCanvas.width || 680;
  const height = msg.height || sharedCanvas.height || 780;
  if (msg.type === 'rank_stop') {
    for (const key of Object.keys(avatarCache)) delete avatarCache[key];
    drawStatus('好友榜同步已关闭', width, height);
    return;
  }
  if (msg.type === 'render_status') {
    drawStatus(msg.text || '正在加载…', width, height);
    return;
  }
  if (!['roguelite', 'zen', 'protocol'].includes(msg.mode) ||
      typeof msg.ruleset !== 'string' || !/^[a-z][a-z0-9-]{1,49}$/.test(msg.ruleset) ||
      typeof msg.seasonId !== 'string' || !/^s(0|[1-9][0-9]*)$/.test(msg.seasonId)) return;
  const heat = msg.mode === 'protocol';
  const key = 'nb_best_v2_' + msg.ruleset + '_' + msg.seasonId + '_' + msg.mode;
  if (msg.key !== key) return;

  drawStatus('正在读取微信好友战绩…', width, height);
  wx.getFriendCloudStorage({
    keyList: [key],
    success: (res) => {
      if (request !== requestId) return;
      const list = Array.isArray(res && res.data) ? res.data : [];
      const entries = list
        .map((u) => {
          const rec = parseRecord(u.KVDataList, key, msg.ruleset, msg.seasonId, msg.mode);
          return {
            nickname: u.nickname || '微信好友',
            avatarUrl: u.avatarUrl || '',
            score: rec.score,
            wave: rec.wave,
            heat,
            health: rec.health,
            turns: rec.turns,
            points: rec.points,
          };
        })
        .filter((e) => heat ? e.health > 0 : e.score > 0)
        .sort((a, b) => b.score - a.score || (heat
          ? b.health - a.health || a.turns - b.turns || b.points - a.points
          : b.wave - a.wave));
      renderList(entries, width, height, request);
    },
    fail: (err) => {
      if (request !== requestId) return;
      const errMsg = String((err && err.errMsg) || '');
      const low = errMsg.toLowerCase();
      if ((err && err.errno === 112) || low.includes('privacy')) {
        drawStatus('需在后台隐私指引添加“微信朋友关系”', width, height);
      } else if (low.includes('auth')) {
        drawStatus('需要授权微信朋友信息后查看好友榜', width, height);
      } else {
        drawStatus('好友榜读取失败，请稍后重试', width, height);
      }
    },
  });
});
