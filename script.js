(function () {
    'use strict';

    var hasLibs = !!(window.gsap && window.ScrollTrigger && window.Lenis);
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    document.addEventListener('DOMContentLoaded', function () {

        // === Toast 提示 ===
        var toastTimer;
        function showToast(msg) {
            var t = document.getElementById('toast');
            if (!t) return;
            t.textContent = msg;
            t.classList.add('show');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2500);
        }
        window.showToast = showToast;

        // === 页脚年份 ===
        var yearEl = document.getElementById('copyYear');
        if (yearEl) yearEl.textContent = String(new Date().getFullYear());

        // === 移动端菜单（含滚动锁定、ESC 关闭、aria 状态） ===
        var menuBtn = document.getElementById('menuBtn');
        var mobileMenu = document.getElementById('mobileMenu');

        if (menuBtn && mobileMenu) {
            var setMenu = function (open) {
                mobileMenu.classList.toggle('open', open);
                mobileMenu.setAttribute('aria-hidden', open ? 'false' : 'true');
                menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
                menuBtn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
                menuBtn.innerHTML = open
                    ? '<svg class="ico" aria-hidden="true"><use href="#i-close"/></svg>'
                    : '<svg class="ico" aria-hidden="true"><use href="#i-bars"/></svg>';
                document.body.classList.toggle('menu-open', open);
            };

            menuBtn.addEventListener('click', function () {
                setMenu(!mobileMenu.classList.contains('open'));
            });

            mobileMenu.querySelectorAll('[data-close-mobile]').forEach(function (link) {
                link.addEventListener('click', function () { setMenu(false); });
            });

            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && mobileMenu.classList.contains('open')) setMenu(false);
            });
        }

        // === 导航栏滚动效果 ===
        var nav = document.getElementById('nav');
        if (nav) {
            var onScroll = function () {
                nav.classList.toggle('scrolled', window.scrollY > 50);
            };
            window.addEventListener('scroll', onScroll, { passive: true });
            onScroll();
        }

        // === 联系表单：AJAX 提交 + 成功态（不跳页） ===
        (function initContactForm() {
            var form = document.querySelector('.contact-form');
            if (!form) return;

            var successEl = document.getElementById('formSuccess');
            var statusEl = document.getElementById('formStatus');
            var submitBtn = form.querySelector('.contact-submit');
            var againBtn = document.getElementById('formAgain');
            var btnLabel = submitBtn ? submitBtn.textContent : '发送消息';
            var endpoint = 'https://formsubmit.co/ajax/zx1732985615@163.com';

            function setBusy(busy) {
                if (!submitBtn) return;
                submitBtn.disabled = busy;
                submitBtn.textContent = busy ? '正在发送…' : btnLabel;
            }

            function setError(msg) {
                if (!statusEl) return;
                statusEl.textContent = msg;
                statusEl.classList.toggle('error', !!msg);
            }

            function showSuccess() {
                form.reset();
                setError('');
                form.classList.add('is-sent');
                if (successEl) {
                    successEl.hidden = false;
                    successEl.classList.remove('in');
                    void successEl.offsetWidth; // 重排一次，让动画可以重复播放
                    successEl.classList.add('in');
                    if (successEl.focus) successEl.focus({ preventScroll: true });
                }
            }

            if (againBtn) {
                againBtn.addEventListener('click', function () {
                    form.classList.remove('is-sent');
                    if (successEl) {
                        successEl.classList.remove('in');
                        successEl.hidden = true;
                    }
                    var first = form.querySelector('input[name="name"]');
                    if (first) first.focus();
                });
            }

            form.addEventListener('submit', function (e) {
                // 没有 fetch 时退回原生提交（FormSubmit 表单页）
                if (!window.fetch || !window.FormData) return;
                e.preventDefault();
                setError('');
                setBusy(true);

                var payload = {};
                new FormData(form).forEach(function (value, key) {
                    payload[key] = value;
                });

                fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    body: JSON.stringify(payload)
                })
                    .then(function (res) { return res.json(); })
                    .then(function (data) {
                        if (data && String(data.success) === 'true') {
                            showSuccess();
                        } else {
                            setError('发送没成功，可以直接发邮件给我：zx1732985615@163.com');
                        }
                    })
                    .catch(function () {
                        setError('网络好像不太行，可以直接发邮件给我：zx1732985615@163.com');
                    })
                    .then(function () { setBusy(false); });
            });
        })();
        // === 头像眨眼：页面出现后眨一次，之后保持睁眼 ===
        (function initAvatarWink() {
            if (!window.matchMedia) return;
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            var start = function () {
                window.setTimeout(function () {
                    document.body.classList.add('wink-once');
                }, 650);
            };
            if (document.readyState === 'complete') start();
            else window.addEventListener('load', start, { once: true });
        })();

        // === Hero 粒子：漂浮 + 连线 + 鼠标吸引与尾迹 ===
        (function initHeroParticles() {
            var canvas = document.getElementById('heroParticles');
            if (!canvas) return;
            var ctx = canvas.getContext('2d');
            if (!ctx) return;

            var hero = canvas.parentElement;
            var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            var LINK = 100;      // 粒子之间连线的最大距离
            var MOUSE_R = 180;   // 鼠标影响半径
            var dpr = 1, w = 0, h = 0;
            var particles = [], trail = [];
            var pointer = { x: 0, y: 0, active: false };
            var raf = null, visible = true, resizeTimer = null;

            function build() {
                var count = Math.round(Math.max(26, Math.min(110, (w * h) / 15000)));
                particles = [];
                for (var i = 0; i < count; i++) {
                    var ang = Math.random() * Math.PI * 2;
                    var sp = 0.12 + Math.random() * 0.22;
                    particles.push({
                        x: Math.random() * w,
                        y: Math.random() * h,
                        vx: Math.cos(ang) * sp,
                        vy: Math.sin(ang) * sp,
                        bx: Math.cos(ang) * sp,
                        by: Math.sin(ang) * sp,
                        r: 0.8 + Math.random() * 1.5,
                        a: 0.2 + Math.random() * 0.45,
                        tw: Math.random() * Math.PI * 2,
                        ts: 0.008 + Math.random() * 0.02
                    });
                }
            }

            function resize() {
                var rect = hero.getBoundingClientRect();
                w = Math.max(1, Math.round(rect.width));
                h = Math.max(1, Math.round(rect.height));
                dpr = Math.min(window.devicePixelRatio || 1, 2);
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                build();
                if (reduce) draw();
            }

            function draw() {
                ctx.clearRect(0, 0, w, h);
                var i, j, p, q, dx, dy, d2, d;

                // 鼠标光晕
                if (pointer.active) {
                    var glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, MOUSE_R);
                    glow.addColorStop(0, 'rgba(190, 174, 245, 0.10)');
                    glow.addColorStop(1, 'rgba(190, 174, 245, 0)');
                    ctx.fillStyle = glow;
                    ctx.beginPath();
                    ctx.arc(pointer.x, pointer.y, MOUSE_R, 0, Math.PI * 2);
                    ctx.fill();
                }

                // 粒子之间连线
                for (i = 0; i < particles.length; i++) {
                    p = particles[i];
                    for (j = i + 1; j < particles.length; j++) {
                        q = particles[j];
                        dx = p.x - q.x;
                        dy = p.y - q.y;
                        d2 = dx * dx + dy * dy;
                        if (d2 > LINK * LINK) continue;
                        d = Math.sqrt(d2);
                        ctx.strokeStyle = 'rgba(206, 190, 240, ' + ((1 - d / LINK) * 0.14).toFixed(3) + ')';
                        ctx.lineWidth = 1;
                        ctx.beginPath();
                        ctx.moveTo(p.x, p.y);
                        ctx.lineTo(q.x, q.y);
                        ctx.stroke();
                    }
                }

                // 鼠标到附近粒子连线
                if (pointer.active) {
                    for (i = 0; i < particles.length; i++) {
                        p = particles[i];
                        dx = p.x - pointer.x;
                        dy = p.y - pointer.y;
                        d = Math.sqrt(dx * dx + dy * dy);
                        if (d > MOUSE_R) continue;
                        ctx.strokeStyle = 'rgba(227, 225, 220, ' + ((1 - d / MOUSE_R) * 0.32).toFixed(3) + ')';
                        ctx.lineWidth = 1;
                        ctx.beginPath();
                        ctx.moveTo(pointer.x, pointer.y);
                        ctx.lineTo(p.x, p.y);
                        ctx.stroke();
                    }
                }

                // 鼠标尾迹
                for (i = 0; i < trail.length; i++) {
                    var tp = trail[i];
                    ctx.beginPath();
                    ctx.arc(tp.x, tp.y, tp.r * tp.life, 0, Math.PI * 2);
                    ctx.fillStyle = 'rgba(227, 225, 220, ' + (tp.life * 0.35).toFixed(3) + ')';
                    ctx.fill();
                }

                // 粒子本体
                for (i = 0; i < particles.length; i++) {
                    p = particles[i];
                    var alpha = p.a * (0.62 + 0.38 * Math.sin(p.tw));
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                    ctx.fillStyle = 'rgba(227, 225, 220, ' + alpha.toFixed(3) + ')';
                    ctx.fill();
                }
            }

            function step() {
                raf = null;
                for (var i = 0; i < particles.length; i++) {
                    var p = particles[i];

                    // 鼠标吸引：越近越强
                    if (pointer.active) {
                        var dx = pointer.x - p.x;
                        var dy = pointer.y - p.y;
                        var dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist < MOUSE_R && dist > 0.5) {
                            var f = (1 - dist / MOUSE_R) * 0.06;
                            p.vx += (dx / dist) * f;
                            p.vy += (dy / dist) * f;
                        }
                    }

                    // 阻尼 + 缓慢回到基础漂移
                    p.vx = p.vx * 0.965 + p.bx * 0.035;
                    p.vy = p.vy * 0.965 + p.by * 0.035;
                    p.x += p.vx;
                    p.y += p.vy;
                    p.tw += p.ts;

                    if (p.x < -20) p.x = w + 20;
                    else if (p.x > w + 20) p.x = -20;
                    if (p.y < -20) p.y = h + 20;
                    else if (p.y > h + 20) p.y = -20;
                }

                for (var t = trail.length - 1; t >= 0; t--) {
                    trail[t].life -= 0.05;
                    if (trail[t].life <= 0) trail.splice(t, 1);
                }

                draw();
                if (visible) raf = window.requestAnimationFrame(step);
            }

            function start() {
                if (raf || !visible || reduce) return;
                raf = window.requestAnimationFrame(step);
            }

            function stop() {
                if (raf) {
                    window.cancelAnimationFrame(raf);
                    raf = null;
                }
            }

            window.addEventListener('pointermove', function (e) {
                if (reduce) return;
                var rect = hero.getBoundingClientRect();
                var x = e.clientX - rect.left;
                var y = e.clientY - rect.top;
                if (y < -40 || y > rect.height + 40) {
                    pointer.active = false;
                    return;
                }
                pointer.x = x;
                pointer.y = y;
                pointer.active = true;
                trail.push({ x: x, y: y, r: 1.4 + Math.random(), life: 1 });
                if (trail.length > 26) trail.splice(0, trail.length - 26);
            }, { passive: true });

            document.addEventListener('mouseleave', function () { pointer.active = false; });
            window.addEventListener('blur', function () { pointer.active = false; });

            window.addEventListener('resize', function () {
                window.clearTimeout(resizeTimer);
                resizeTimer = window.setTimeout(resize, 150);
            });

            if ('IntersectionObserver' in window) {
                new IntersectionObserver(function (entries) {
                    visible = entries[0].isIntersecting;
                    if (visible) start();
                    else stop();
                }, { threshold: 0.02 }).observe(hero);
            }

            resize();
            if (!reduce) start();
        })();

        // === 动画初始化（库缺失或用户偏好减少动效时整体跳过） ===
        var useMotion = hasLibs && !reduceMotion;

        if (useMotion) {
            try {
                initPageAnimations();
                initSmoothScroll();
            } catch (err) {
                // 动画失败也不能影响内容可读性：直接把文字复位
                document.documentElement.classList.remove('js');
                document.documentElement.classList.add('anim-failed');
                if (window.console) console.warn('[motion] 初始化失败，已回退为静态显示', err);
            }
        } else {
            document.documentElement.classList.remove('js');
            document.documentElement.classList.add('no-js');
        }

        function initPageAnimations() {
            gsap.registerPlugin(ScrollTrigger);

            // Hero 标题
            gsap.to('.hero-title span', {
                y: 0,
                duration: 1.5,
                ease: 'power4.out'
            });

            // Hero 副标题
            gsap.to('.hero-sub', { opacity: 1, duration: 1, delay: 0.5 });

            // 兜底：首屏动画若因后台标签页 rAF 被节流而未推进，3 秒后强制显示
            setTimeout(function () {
                var heroSpan = document.querySelector('.hero-title span');
                if (heroSpan) {
                    var t = getComputedStyle(heroSpan).transform;
                    if (t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)') heroSpan.style.transform = 'none';
                }
                var sub = document.querySelector('.hero-sub');
                if (sub && getComputedStyle(sub).opacity !== '1') sub.style.opacity = '1';
            }, 3000);

            // 标题逐字显示
            document.querySelectorAll('.section-heading').forEach(function (el) {
                var text = el.textContent;
                el.textContent = '';
                text.split('').forEach(function (char) {
                    if (char === ' ') {
                        el.appendChild(document.createTextNode(' '));
                    } else {
                        var wrap = document.createElement('span');
                        wrap.className = 'word-wrap';
                        var inner = document.createElement('span');
                        inner.className = 'word-inner';
                        inner.textContent = char;
                        wrap.appendChild(inner);
                        el.appendChild(wrap);
                    }
                });
                gsap.to(el.querySelectorAll('.word-inner'), {
                    y: '0%',
                    duration: 1,
                    ease: 'power3.out',
                    stagger: 0.02,
                    scrollTrigger: { trigger: el, start: 'top 85%', toggleActions: 'play none none reverse' }
                });
            });

            // 项目列表
            gsap.utils.toArray('.project-item').forEach(function (item) {
                gsap.from(item, {
                    opacity: 0,
                    y: 30,
                    duration: 0.8,
                    ease: 'power3.out',
                    scrollTrigger: { trigger: item, start: 'top 90%', toggleActions: 'play none none reverse' }
                });
            });

            // 技能卡片
            gsap.utils.toArray('.skill-card').forEach(function (card) {
                gsap.from(card, {
                    opacity: 0,
                    y: 40,
                    duration: 0.8,
                    ease: 'power3.out',
                    scrollTrigger: { trigger: card, start: 'top 85%', toggleActions: 'play none none reverse' }
                });
            });

            // 个人资料卡与侧栏小部件
            gsap.from('.profile-card', {
                opacity: 0,
                y: 40,
                duration: 1,
                ease: 'power3.out',
                scrollTrigger: { trigger: '.profile-card', start: 'top 85%' }
            });

            gsap.from('.widget-card', {
                opacity: 0,
                y: 30,
                duration: 0.8,
                stagger: 0.2,
                ease: 'power3.out',
                scrollTrigger: { trigger: '.widgets-column', start: 'top 85%' }
            });

            // 联系区淡入
            gsap.from('.contact-grid', {
                y: 40,
                opacity: 0,
                scrollTrigger: { trigger: '.contact-grid', start: 'top 85%' }
            });
        }

        function initSmoothScroll() {
            // 只由 gsap.ticker 单一驱动（原版本 raf 循环与 ticker 同时调用 lenis.raf，导致重复推进）
            var lenis = new Lenis({
                duration: 1.2,
                easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
                smoothWheel: true
            });

            lenis.on('scroll', ScrollTrigger.update);
            gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
            gsap.ticker.lagSmoothing(0);

            // 锚点平滑滚动
            document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
                anchor.addEventListener('click', function (e) {
                    var href = this.getAttribute('href');
                    if (!href || href === '#') return;
                    var target = document.querySelector(href);
                    if (target) {
                        e.preventDefault();
                        lenis.scrollTo(target, { offset: -60 });
                    }
                });
            });
        }

        // === 时钟（只显示到分钟，按分钟对齐刷新，避免每秒无谓渲染） ===
        var clockEl = document.getElementById('clock');
        function updateClock() {
            if (!clockEl) return;
            var now = new Date();
            clockEl.textContent = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        }
        if (clockEl) {
            updateClock();
            var msToNextMinute = 60000 - (Date.now() % 60000);
            setTimeout(function () {
                updateClock();
                setInterval(updateClock, 60000);
            }, msToNextMinute);
        }

        // === 日历 ===
        function generateCalendar() {
            var now = new Date();
            var year = now.getFullYear();
            var month = now.getMonth();
            var today = now.getDate();
            var monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

            var headerEl = document.getElementById('calendar-month-year');
            if (headerEl) headerEl.textContent = year + '年 ' + monthNames[month];

            var datesContainer = document.getElementById('calendar-dates');
            if (!datesContainer) return;

            var firstDayOfMonth = new Date(year, month, 1).getDay();
            var startDay = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
            var daysInMonth = new Date(year, month + 1, 0).getDate();

            var frag = document.createDocumentFragment();

            for (var i = 0; i < startDay; i++) {
                var emptyCell = document.createElement('div');
                emptyCell.className = 'calendar-date empty';
                frag.appendChild(emptyCell);
            }

            for (var day = 1; day <= daysInMonth; day++) {
                var dateCell = document.createElement('div');
                dateCell.className = 'calendar-date';
                dateCell.textContent = String(day);
                if (day === today) {
                    dateCell.classList.add('today');
                    dateCell.setAttribute('aria-current', 'date');
                }
                frag.appendChild(dateCell);
            }

            datesContainer.textContent = '';
            datesContainer.appendChild(frag);
        }

        generateCalendar();
    });
})();

// === 首页技术博客卡片：读取 blog/index.json ===
(function () {
    'use strict';

    var MAX_CARDS = 3;

    function escapeText(value) {
        return String(value == null ? '' : value);
    }

    function buildCard(post) {
        var a = document.createElement('a');
        a.className = 'blog-card';
        a.href = post.url;

        var meta = document.createElement('div');
        meta.className = 'blog-card-meta';

        var date = document.createElement('span');
        date.textContent = escapeText(post.date);
        meta.appendChild(date);

        (post.tags || []).slice(0, 2).forEach(function (tag) {
            var chip = document.createElement('span');
            chip.className = 'blog-card-tag';
            chip.textContent = escapeText(tag);
            meta.appendChild(chip);
        });

        var title = document.createElement('h3');
        title.textContent = escapeText(post.title);

        var summary = document.createElement('p');
        summary.textContent = escapeText(post.summary);

        a.appendChild(meta);
        a.appendChild(title);
        a.appendChild(summary);

        if (post.view) {
            var view = document.createElement('div');
            view.className = 'blog-card-view';
            view.textContent = '观点：' + escapeText(post.view);
            a.appendChild(view);
        }

        return a;
    }

    document.addEventListener('DOMContentLoaded', function () {
        var list = document.getElementById('blogList');
        if (!list || !window.fetch) return;

        fetch('blog/index.json', { cache: 'no-cache' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (data) {
                var posts = (data && data.posts) || [];
                if (!posts.length) return;

                var frag = document.createDocumentFragment();
                posts.slice(0, MAX_CARDS).forEach(function (post) {
                    frag.appendChild(buildCard(post));
                });
                list.textContent = '';
                list.appendChild(frag);
            })
            .catch(function () {
                list.innerHTML = '<p class="blog-empty">文章列表加载失败，可直接访问 <a href="blog/">博客目录</a>。</p>';
            });
    });
})();
