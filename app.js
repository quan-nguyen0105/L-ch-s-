(function () {
  'use strict';

  const TOTAL_LESSONS = 9;
  const STORAGE_KEY = 'lichsu-results-v1';
  const SHUFFLE_KEY = 'lichsu-shuffle';

  const lessons = (window.LESSONS || []).slice().sort((a, b) => a.id - b.id);
  const app = document.getElementById('app');

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    });
    (children || []).forEach(c => c && node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return node;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function loadResults() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) { return {}; }
  }
  function persist(all) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(all)); } catch (e) { /* trình duyệt chặn lưu trữ: bỏ qua */ }
  }
  function saveResult(id, data) {
    const all = loadResults();
    const prev = all[id] || { attempts: 0, best: 0 };
    all[id] = {
      last: data.score10,
      best: Math.max(prev.best || 0, data.score10),
      attempts: (prev.attempts || 0) + 1,
      correct: data.correct,
      total: data.total,
      date: new Date().toISOString()
    };
    persist(all);
  }
  function clearResult(id) {
    const all = loadResults();
    delete all[id];
    persist(all);
  }
  const isShuffleOn = () => localStorage.getItem(SHUFFLE_KEY) !== '0';
  function setShuffle(on) {
    try { localStorage.setItem(SHUFFLE_KEY, on ? '1' : '0'); } catch (e) { /* bỏ qua */ }
  }
  const fmt = n => (Math.round(n * 100) / 100).toString().replace('.', ',');

  /* ---------- trang chủ ---------- */
  function renderHome() {
    document.title = 'Ôn tập Lịch sử – Trắc nghiệm';
    const results = loadResults();
    const grid = el('div', { class: 'grid' });

    for (let i = 1; i <= TOTAL_LESSONS; i++) {
      const lesson = lessons.find(l => l.id === i);
      if (!lesson) {
        grid.appendChild(el('div', { class: 'card locked' }, [
          el('span', { class: 'badge soon', text: 'Sắp có' }),
          el('h3', { text: 'Bài ' + i }),
          el('div', { class: 'sub', text: 'Chưa có câu hỏi.' })
        ]));
        continue;
      }
      const r = results[i];
      const card = el('div', { class: 'card' }, [
        el('span', { class: 'badge' + (r ? ' done' : ''), text: r ? 'Đã làm ' + r.attempts + ' lần' : 'Chưa làm' }),
        el('h3', { text: 'Bài ' + i }),
        el('div', { class: 'sub', text: lesson.title }),
        el('div', { class: 'meta', text: lesson.mcq.length + ' câu trắc nghiệm • ' + lesson.tf.length + ' câu Đúng/Sai' }),
        r ? el('div', { class: 'meta', text: 'Lần gần nhất: ' + fmt(r.last) + '/10 • Cao nhất: ' + fmt(r.best) + '/10' }) : null
      ]);
      const actions = el('div', { class: 'actions' }, [
        el('a', { class: 'btn', href: '#/bai/' + i, text: r ? 'Làm lại' : 'Làm bài' })
      ]);
      if (r) {
        const delBtn = el('button', { class: 'btn ghost', text: 'Xoá kết quả' });
        delBtn.addEventListener('click', () => {
          if (delBtn.dataset.sure) { clearResult(i); renderHome(); return; }
          delBtn.dataset.sure = '1';
          delBtn.textContent = 'Bấm lần nữa để xoá';
        });
        actions.appendChild(delBtn);
      }
      card.appendChild(actions);
      grid.appendChild(card);
    }

    app.replaceChildren(
      el('h1', { text: 'Trắc nghiệm Lịch sử' }),
      el('p', { class: 'lead', text: 'Chọn một bài để làm. Làm xong sẽ có điểm, xem lại đáp án và có thể làm lại bất cứ lúc nào.' }),
      grid
    );
    window.scrollTo(0, 0);
  }

  /* ---------- trang làm bài ---------- */
  function renderQuiz(id) {
    const lesson = lessons.find(l => l.id === id);
    if (!lesson) { location.hash = '#/'; return; }
    document.title = 'Bài ' + id + ' – Ôn tập Lịch sử';

    // Xáo trộn câu hỏi và phương án mỗi lần làm; đáp án đúng luôn là phương án đầu trong file dữ liệu
    const doShuffle = isShuffleOn();
    const mix = arr => (doShuffle ? shuffle(arr) : arr.slice());
    const mcq = mix(lesson.mcq).map(q => ({
      q: q.q,
      options: mix(q.o.map((text, i) => ({ text, correct: i === 0 })))
    }));
    const tf = mix(lesson.tf).map(g => Object.assign({}, g, { s: mix(g.s) }));
    const answers = { mcq: {}, tf: {} };
    let submitted = false;
    let warned = false;

    const root = el('div');
    const totalItems = mcq.length + tf.reduce((n, g) => n + g.s.length, 0);
    const pt = 10 / totalItems; // mỗi câu trắc nghiệm / mỗi ý Đúng-Sai có điểm bằng nhau, tổng 10 điểm
    const scoreTag = max => el('span', { class: 'qscore', text: fmt(max) + 'đ' });

    const resultBox = el('div');
    root.append(
      el('div', {}, [
        el('a', { href: '#/', class: 'btn secondary', text: '← Danh sách bài' }),
        el('h1', { text: 'Bài ' + id, style: 'margin-top:16px' }),
        el('p', { class: 'lead', text: lesson.title }),
        shuffleToggle()
      ]),
      resultBox
    );

    function shuffleToggle() {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = doShuffle;
      cb.addEventListener('change', () => { setShuffle(cb.checked); renderQuiz(id); });
      return el('label', { class: 'toggle' }, [cb, ' Xáo trộn câu hỏi và đáp án (đổi sẽ làm lại bài)']);
    }

    const mcqSection = el('div');
    mcqSection.appendChild(el('h2', { class: 'section-title', text: 'Phần I. Trắc nghiệm nhiều lựa chọn (' + mcq.length + ' câu)' }));
    const mcqNodes = mcq.map((item, qi) => {
      const box = el('div', { class: 'q' });
      const qs = scoreTag(pt);
      box.appendChild(el('div', { class: 'q-head' }, [el('span', { class: 'no', text: 'Câu ' + (qi + 1) + '.' }), item.q, qs]));
      const optNodes = item.options.map((opt, oi) => {
        const input = el('input', { type: 'radio', name: 'mcq' + qi });
        const label = el('label', { class: 'opt' }, [input, el('span', {}, [String.fromCharCode(65 + oi) + '. ' + opt.text])]);
        input.addEventListener('change', () => {
          if (submitted) return;
          answers.mcq[qi] = oi;
          optNodes.forEach((n, k) => n.label.classList.toggle('selected', k === oi));
          updateProgress();
        });
        box.appendChild(label);
        return { label, input };
      });
      mcqSection.appendChild(box);
      return { box, optNodes, qs };
    });
    root.appendChild(mcqSection);

    const tfNodes = [];
    if (tf.length) {
      const tfSection = el('div');
      tfSection.appendChild(el('h2', { class: 'section-title', text: 'Phần II. Trắc nghiệm Đúng/Sai (' + tf.length + ' câu)' }));
      tf.forEach((group, gi) => {
        const box = el('div', { class: 'q' });
        const qs = scoreTag(pt * group.s.length);
        box.appendChild(el('div', { class: 'q-head' }, [
          el('span', { class: 'no', text: 'Câu ' + (mcq.length + gi + 1) + '.' }),
          'Đọc thông tin sau và cho biết mỗi ý là Đúng hay Sai.',
          qs
        ]));
        const ctx = el('div', { class: 'ctx' });
        ctx.appendChild(document.createTextNode(group.ctx));
        if (group.table) {
          const table = el('table');
          group.table.forEach((row, ri) => {
            const tr = el('tr');
            row.forEach(cell => tr.appendChild(el(ri === 0 ? 'th' : 'td', { text: cell })));
            table.appendChild(tr);
          });
          ctx.appendChild(table);
        }
        if (group.src) ctx.appendChild(el('span', { class: 'src', text: group.src }));
        box.appendChild(ctx);

        const stmtNodes = group.s.map((st, si) => {
          const name = 'tf' + gi + '_' + si;
          const btns = [];
          [[true, 'Đúng'], [false, 'Sai']].forEach(([val, label]) => {
            const input = el('input', { type: 'radio', name });
            const lab = el('label', { class: 'tfbtn' }, [input, label]);
            input.addEventListener('change', () => {
              if (submitted) return;
              answers.tf[gi + '_' + si] = val;
              btns.forEach(b => b.lab.classList.toggle('selected', b.val === val));
              updateProgress();
            });
            btns.push({ lab, input, val });
          });
          const txt = el('div', { class: 'txt' }, [String.fromCharCode(97 + si) + ') ' + st[0]]);
          box.appendChild(el('div', { class: 'stmt' }, [txt, el('div', { class: 'tf' }, btns.map(b => b.lab))]));
          return { txt, btns, truth: st[1] };
        });
        tfSection.appendChild(box);
        tfNodes.push({ box, stmtNodes, qs });
      });
      root.appendChild(tfSection);
    }

    const progress = el('div', { class: 'progress' });
    const bar = el('div', { class: 'submit-bar' }, [progress, el('button', { class: 'btn', text: 'Nộp bài', onclick: onSubmit })]);
    root.appendChild(bar);

    function answeredCount() {
      return Object.keys(answers.mcq).length + Object.keys(answers.tf).length;
    }
    function updateProgress() {
      progress.textContent = 'Đã trả lời ' + answeredCount() + '/' + totalItems;
      progress.style.color = '';
      warned = false;
    }
    updateProgress();

    function onSubmit() {
      const left = totalItems - answeredCount();
      if (left > 0 && !warned) {
        warned = true;
        progress.textContent = 'Bạn còn ' + left + ' ý chưa trả lời. Bấm "Nộp bài" lần nữa để nộp.';
        progress.style.color = '#b91c1c';
        return;
      }
      submitted = true;
      root.classList.add('locked-quiz');

      let correct = 0;
      const perQ = [];
      const showQ = (node, no, got, max) => {
        node.qs.textContent = fmt(got) + '/' + fmt(max) + 'đ';
        node.qs.classList.add(got >= max - 1e-9 ? 'full' : got > 0 ? 'part' : 'zero');
        perQ.push({ no, got, max });
      };
      mcqNodes.forEach((n, qi) => {
        const chosen = answers.mcq[qi];
        const ok = chosen !== undefined && mcq[qi].options[chosen].correct;
        if (ok) correct++;
        n.box.classList.add(ok ? 'correct' : 'wrong');
        n.optNodes.forEach((o, oi) => {
          o.input.disabled = true;
          o.label.classList.remove('selected');
          if (mcq[qi].options[oi].correct) o.label.classList.add('is-correct');
          else if (oi === chosen) o.label.classList.add('is-wrong');
        });
        showQ(n, qi + 1, ok ? pt : 0, pt);
      });
      tfNodes.forEach((g, gi) => {
        let groupOk = true;
        let groupCorrect = 0;
        g.stmtNodes.forEach((s, si) => {
          const chosen = answers.tf[gi + '_' + si];
          const ok = chosen === s.truth;
          if (ok) { correct++; groupCorrect++; } else groupOk = false;
          s.btns.forEach(b => {
            b.input.disabled = true;
            b.lab.classList.remove('selected');
            if (b.val === s.truth) b.lab.classList.add('is-correct');
            else if (b.val === chosen) b.lab.classList.add('is-wrong');
          });
          const note = ok ? '✔ Chính xác'
            : (chosen === undefined ? '✘ Chưa trả lời' : '✘ Chưa đúng') + ' – đáp án: ' + (s.truth ? 'Đúng' : 'Sai');
          s.txt.appendChild(el('div', { class: 'verdict ' + (ok ? 'ok' : 'no'), text: note }));
        });
        g.box.classList.add(groupOk ? 'correct' : 'wrong');
        showQ(g, mcq.length + gi + 1, groupCorrect * pt, g.stmtNodes.length * pt);
      });

      const score10 = Math.round(correct * pt * 100) / 100;
      saveResult(id, { score10, correct, total: totalItems });

      resultBox.replaceChildren(el('div', { class: 'result' }, [
        el('div', { text: 'Kết quả Bài ' + id }),
        el('div', { class: 'score', text: fmt(score10) + ' / 10' }),
        el('div', { class: 'detail', text: 'Đúng ' + correct + '/' + totalItems + ' ý • mỗi ý ' + fmt(pt) + ' điểm' }),
        el('div', { class: 'breakdown' }, perQ.map(q =>
          el('span', { class: 'chip ' + (q.got >= q.max - 1e-9 ? 'full' : q.got > 0 ? 'part' : 'zero'), text: 'Câu ' + q.no + ': ' + fmt(q.got) }))),
        el('div', { class: 'actions' }, [
          el('button', { class: 'btn secondary', text: '🔁 Làm lại', onclick: () => renderQuiz(id) }),
          el('a', { class: 'btn secondary', href: '#/', text: 'Về danh sách bài' })
        ])
      ]));
      bar.replaceChildren(
        el('div', { class: 'progress', text: 'Đã nộp bài – xem lại đáp án bên trên.' }),
        el('button', { class: 'btn', text: '🔁 Làm lại', onclick: () => renderQuiz(id) })
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    app.replaceChildren(root);
    window.scrollTo(0, 0);
  }

  function route() {
    const m = location.hash.match(/^#\/bai\/(\d+)$/);
    if (m) renderQuiz(parseInt(m[1], 10));
    else renderHome();
  }
  window.addEventListener('hashchange', route);
  route();
})();
