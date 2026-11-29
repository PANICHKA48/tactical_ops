(() => {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let W = window.innerWidth;
    let H = window.innerHeight;
    function resize() {
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingQuality = 'high';
    }
    window.addEventListener('resize', resize);
    resize();

    const WEAPONS = {
        ar: { name: 'Автомат', mag: 30, rate: 120, reload: 1300, dmg: 26, speed: 15, spread: 0.06, pellets: 1, pierce: false },
        sg: { name: 'Дробовик', mag: 6, rate: 520, reload: 1500, dmg: 22, speed: 13, spread: 0.24, pellets: 6, pierce: false },
        sr: { name: 'Снайперка', mag: 5, rate: 750, reload: 1700, dmg: 95, speed: 24, spread: 0.01, pellets: 1, pierce: true }
    };

    const MAP_W = 1600;
    const MAP_H = 1200;

    let selectedWeapon = 'ar';
    let sector = 1;
    let running = false;
    let lastShot = 0;
    let reloadingUntil = 0;
    let thermalUntil = 0;
    let shake = 0;

    const player = {
        x: 180, y: 600, r: 16, angle: 0, hp: 100, maxHp: 100,
        ammo: 30, grenades: 2, thermals: 2, drones: 1
    };

    let walls = [];
    let barrels = [];
    let enemies = [];
    let bullets = [];
    let grenades = [];
    let particles = [];
    let drone = null;
    let evacZone = { x: 1450, y: 600, r: 48, active: false };

    const keys = {};
    const mouse = { x: W / 2, y: H / 2, down: false };
    const moveStick = { active: false, id: null, sx: 0, sy: 0, dx: 0, dy: 0 };
    const aimStick = { active: false, id: null, sx: 0, sy: 0, dx: 0, dy: 0 };

    function buildSector(lvl) {
        walls = [
            { x: 0, y: 0, w: MAP_W, h: 24 },
            { x: 0, y: MAP_H - 24, w: MAP_W, h: 24 },
            { x: 0, y: 0, w: 24, h: MAP_H },
            { x: MAP_W - 24, y: 0, w: 24, h: MAP_H }
        ];
        barrels = [];
        enemies = [];
        bullets = [];
        grenades = [];
        particles = [];
        drone = null;
        thermalUntil = 0;
        reloadingUntil = 0;

        const wSpec = WEAPONS[selectedWeapon];
        player.x = 160;
        player.y = MAP_H / 2;
        player.hp = Math.min(player.maxHp, player.hp + 35);
        player.ammo = wSpec.mag;
        player.grenades = Math.min(3, player.grenades + 1);
        player.thermals = Math.min(2, player.thermals + 1);
        player.drones = 1;
        evacZone = { x: MAP_W - 130, y: MAP_H / 2, r: 52, active: false };

        for (let i = 0; i < 16; i++) {
            const horizontal = Math.random() > 0.5;
            const bw = horizontal ? 110 + Math.random() * 80 : 34;
            const bh = horizontal ? 34 : 110 + Math.random() * 80;
            const bx = 320 + Math.random() * (MAP_W - 560);
            const by = 100 + Math.random() * (MAP_H - 240);
            walls.push({ x: bx, y: by, w: bw, h: bh });
        }

        for (let i = 0; i < 6; i++) {
            barrels.push({
                x: 380 + Math.random() * (MAP_W - 550),
                y: 120 + Math.random() * (MAP_H - 240),
                r: 14, hp: 30
            });
        }

        const count = 5 + lvl * 2;
        for (let i = 0; i < count; i++) {
            let ex = 420 + Math.random() * (MAP_W - 500);
            let ey = 90 + Math.random() * (MAP_H - 180);
            while (rectCircleHit(ex, ey, 20)) {
                ex = 420 + Math.random() * (MAP_W - 500);
                ey = 90 + Math.random() * (MAP_H - 180);
            }
            const heavy = lvl >= 2 && Math.random() < 0.25;
            enemies.push({
                x: ex, y: ey, r: heavy ? 19 : 15,
                hp: heavy ? 110 : 55 + lvl * 5,
                maxHp: heavy ? 110 : 55 + lvl * 5,
                angle: Math.random() * Math.PI * 2,
                alert: false,
                lastShot: 0,
                speed: heavy ? 1.4 : 2.1,
                heavy
            });
        }
        updateHud();
    }

    function rectCircleHit(cx, cy, cr) {
        for (const w of walls) {
            const nx = Math.max(w.x, Math.min(cx, w.x + w.w));
            const ny = Math.max(w.y, Math.min(cy, w.y + w.h));
            const dx = cx - nx;
            const dy = cy - ny;
            if (dx * dx + dy * dy < cr * cr) return true;
        }
        return false;
    }

    function lineOfSight(x1, y1, x2, y2) {
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const steps = Math.ceil(dist / 16);
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            if (rectCircleHit(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3)) return false;
        }
        return true;
    }
    function updateHud() {
        document.getElementById('hud-hp').textContent = Math.max(0, Math.ceil(player.hp));
        document.getElementById('hud-lvl').textContent = sector;
        document.getElementById('hud-enemies').textContent = enemies.length;
        const wSpec = WEAPONS[selectedWeapon];
        document.getElementById('hud-ammo').textContent = reloadingUntil > performance.now()
            ? 'ПЕРЕЗАРЯДКА...'
            : `${player.ammo}/${wSpec.mag}`;
        document.getElementById('cnt-grenade').textContent = player.grenades;
        document.getElementById('cnt-thermal').textContent = player.thermals;
        document.getElementById('cnt-drone').textContent = player.drones;
        document.getElementById('btn-grenade').disabled = player.grenades <= 0;
        document.getElementById('btn-thermal').disabled = player.thermals <= 0;
        document.getElementById('btn-drone').disabled = player.drones <= 0;
        document.getElementById('btn-thermal').classList.toggle('active-gadget', thermalUntil > performance.now());
    }

    function spawnParticles(x, y, color, count) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1 + Math.random() * 5;
            particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 18 + Math.random() * 14, color });
        }
    }

    function explode(x, y, radius, maxDmg) {
        TacAudio.explosion();
        shake = 14;
        spawnParticles(x, y, '#fb923c', 28);
        spawnParticles(x, y, '#fef08a', 16);
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            const d = Math.hypot(e.x - x, e.y - y);
            if (d < radius) {
                e.hp -= maxDmg * (1 - d / radius);
                e.alert = true;
                if (e.hp <= 0) {
                    spawnParticles(e.x, e.y, '#ef4444', 18);
                    enemies.splice(i, 1);
                }
            }
        }
        for (let i = barrels.length - 1; i >= 0; i--) {
            const b = barrels[i];
            if (Math.hypot(b.x - x, b.y - y) < radius * 0.85) {
                barrels.splice(i, 1);
                explode(b.x, b.y, 140, 120);
            }
        }
        const pd = Math.hypot(player.x - x, player.y - y);
        if (pd < radius * 0.75) player.hp -= (maxDmg * 0.5) * (1 - pd / radius);
        updateHud();
    }

    function triggerReload() {
        const wSpec = WEAPONS[selectedWeapon];
        if (reloadingUntil > performance.now() || player.ammo === wSpec.mag) return;
        reloadingUntil = performance.now() + wSpec.reload;
        TacAudio.reload();
        updateHud();
        setTimeout(() => {
            if (!running) return;
            player.ammo = wSpec.mag;
            reloadingUntil = 0;
            updateHud();
        }, wSpec.reload);
    }

    function throwGrenade() {
        if (!running || player.grenades <= 0) return;
        player.grenades--;
        grenades.push({
            x: player.x + Math.cos(player.angle) * 20,
            y: player.y + Math.sin(player.angle) * 20,
            vx: Math.cos(player.angle) * 9,
            vy: Math.sin(player.angle) * 9,
            fuse: 65
        });
        updateHud();
    }

    function activateThermal() {
        if (!running || player.thermals <= 0 || thermalUntil > performance.now()) return;
        player.thermals--;
        thermalUntil = performance.now() + 8000;
        TacAudio.thermal();
        updateHud();
    }

    function launchDrone() {
        if (!running || player.drones <= 0) return;
        player.drones--;
        TacAudio.drone();
        drone = {
            x: player.x, y: player.y,
            vx: Math.cos(player.angle) * 5.5,
            vy: Math.sin(player.angle) * 5.5,
            life: 240
        };
        updateHud();
    }

    function tryShoot() {
        const now = performance.now();
        const wSpec = WEAPONS[selectedWeapon];
        if (reloadingUntil > now || now - lastShot < wSpec.rate) return;
        if (player.ammo <= 0) { triggerReload(); return; }
        lastShot = now;
        player.ammo--;
        TacAudio.shoot(selectedWeapon);
        shake = Math.max(shake, selectedWeapon === 'sr' ? 7 : 3);
        for (let i = 0; i < wSpec.pellets; i++) {
            const a = player.angle + (Math.random() - 0.5) * wSpec.spread;
            bullets.push({
                x: player.x + Math.cos(player.angle) * 22,
                y: player.y + Math.sin(player.angle) * 22,
                vx: Math.cos(a) * wSpec.speed,
                vy: Math.sin(a) * wSpec.speed,
                dmg: wSpec.dmg, fromPlayer: true, pierce: wSpec.pierce, life: 70
            });
        }
        for (const e of enemies) {
            if (Math.hypot(e.x - player.x, e.y - player.y) < 420) e.alert = true;
        }
        if (player.ammo === 0) triggerReload();
        updateHud();
    }

    function moveEntity(ent, dx, dy) {
        if (!rectCircleHit(ent.x + dx, ent.y, ent.r)) ent.x += dx;
        if (!rectCircleHit(ent.x, ent.y + dy, ent.r)) ent.y += dy;
    }
    function update() {
        if (!running) return;
        const now = performance.now();
        if (shake > 0) shake *= 0.85;

        let mx = 0, my = 0;
        if (keys['KeyW'] || keys['ArrowUp']) my -= 1;
        if (keys['KeyS'] || keys['ArrowDown']) my += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
        if (moveStick.active) { mx = moveStick.dx; my = moveStick.dy; }
        const mLen = Math.hypot(mx, my);
        if (mLen > 0.05) {
            const sp = 3.4;
            moveEntity(player, (mx / Math.max(1, mLen)) * sp, (my / Math.max(1, mLen)) * sp);
        }

        const camX = Math.max(0, Math.min(MAP_W - W, player.x - W / 2));
        const camY = Math.max(0, Math.min(MAP_H - H, player.y - H / 2));
        if (aimStick.active) {
            if (Math.hypot(aimStick.dx, aimStick.dy) > 0.15) {
                player.angle = Math.atan2(aimStick.dy, aimStick.dx);
                tryShoot();
            }
        } else {
            player.angle = Math.atan2(mouse.y + camY - player.y, mouse.x + camX - player.x);
            if (mouse.down) tryShoot();
        }

        if (drone) {
            drone.x += drone.vx; drone.y += drone.vy;
            drone.vx *= 0.985; drone.vy *= 0.985;
            drone.life--;
            for (const e of enemies) {
                if (Math.hypot(e.x - drone.x, e.y - drone.y) < 280) e.spotted = now + 4000;
            }
            if (drone.life <= 0) drone = null;
        }

        for (let i = grenades.length - 1; i >= 0; i--) {
            const g = grenades[i];
            if (rectCircleHit(g.x + g.vx, g.y, 6)) g.vx *= -0.5;
            if (rectCircleHit(g.x, g.y + g.vy, 6)) g.vy *= -0.5;
            g.x += g.vx; g.y += g.vy;
            g.vx *= 0.93; g.vy *= 0.93;
            g.fuse--;
            if (g.fuse <= 0) {
                grenades.splice(i, 1);
                explode(g.x, g.y, 165, 130);
            }
        }

        for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.x += b.vx; b.y += b.vy; b.life--;
            if (b.life <= 0 || rectCircleHit(b.x, b.y, 3)) {
                spawnParticles(b.x, b.y, '#94a3b8', 4);
                bullets.splice(i, 1);
                continue;
            }
            if (b.fromPlayer) {
                let hit = false;
                for (let j = barrels.length - 1; j >= 0; j--) {
                    const br = barrels[j];
                    if (Math.hypot(b.x - br.x, b.y - br.y) < br.r + 4) {
                        br.hp -= b.dmg; hit = true;
                        if (br.hp <= 0) { barrels.splice(j, 1); explode(br.x, br.y, 150, 125); }
                        break;
                    }
                }
                for (let j = enemies.length - 1; j >= 0 && !hit; j--) {
                    const e = enemies[j];
                    if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 4) {
                        e.hp -= b.dmg; e.alert = true;
                        TacAudio.hit();
                        spawnParticles(b.x, b.y, '#ef4444', 7);
                        if (e.hp <= 0) {
                            spawnParticles(e.x, e.y, '#dc2626', 16);
                            enemies.splice(j, 1);
                            updateHud();
                        }
                        if (!b.pierce) hit = true;
                        break;
                    }
                }
                if (hit) bullets.splice(i, 1);
            } else if (Math.hypot(b.x - player.x, b.y - player.y) < player.r) {
                player.hp -= b.dmg;
                TacAudio.hit();
                spawnParticles(player.x, player.y, '#ef4444', 6);
                bullets.splice(i, 1);
                updateHud();
            }
        }

        for (const e of enemies) {
            const dist = Math.hypot(player.x - e.x, player.y - e.y);
            const canSee = dist < 440 && lineOfSight(e.x, e.y, player.x, player.y);
            if (canSee) e.alert = true;
            if (e.alert) {
                e.angle = Math.atan2(player.y - e.y, player.x - e.x);
                if (!canSee || dist > 230) {
                    moveEntity(e, Math.cos(e.angle) * e.speed, Math.sin(e.angle) * e.speed);
                }
                if (canSee && now - e.lastShot > (e.heavy ? 900 : 680)) {
                    e.lastShot = now;
                    TacAudio.enemyShoot();
                    const a = e.angle + (Math.random() - 0.5) * 0.14;
                    bullets.push({
                        x: e.x + Math.cos(e.angle) * 18, y: e.y + Math.sin(e.angle) * 18,
                        vx: Math.cos(a) * 10, vy: Math.sin(a) * 10,
                        dmg: e.heavy ? 16 : 10, fromPlayer: false, life: 60
                    });
                }
            }
        }
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy; p.life--;
            if (p.life <= 0) particles.splice(i, 1);
        }

        if (enemies.length === 0) evacZone.active = true;
        if (evacZone.active && Math.hypot(player.x - evacZone.x, player.y - evacZone.y) < evacZone.r) {
            running = false;
            document.getElementById('end-title').textContent = `СЕКТОР ${sector} ЗАЧИЩЕН!`;
            document.getElementById('end-stats').textContent = `Здоровье: ${Math.ceil(player.hp)}% · Эвакуация выполнена`;
            document.getElementById('btn-next').textContent = `В СЕКТОР ${sector + 1}`;
            document.getElementById('end-modal').style.display = 'flex';
        } else if (player.hp <= 0) {
            running = false;
            document.getElementById('end-title').textContent = 'БОЕЦ ПОГИБ';
            document.getElementById('end-stats').textContent = `Пройдено секторов: ${sector - 1}`;
            document.getElementById('btn-next').textContent = 'ЗАНОВО С СЕКТОРА 1';
            sector = 0;
            document.getElementById('end-modal').style.display = 'flex';
        }
    }

    function draw() {
        const now = performance.now();
        const thermal = thermalUntil > now;
        const camX = Math.max(0, Math.min(MAP_W - W, player.x - W / 2)) + (Math.random() - 0.5) * shake;
        const camY = Math.max(0, Math.min(MAP_H - H, player.y - H / 2)) + (Math.random() - 0.5) * shake;

        ctx.fillStyle = thermal ? '#030816' : '#0b111a';
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.translate(-camX, -camY);

        ctx.strokeStyle = thermal ? 'rgba(56,189,248,0.08)' : 'rgba(148,163,184,0.06)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= MAP_W; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, MAP_H); ctx.stroke(); }
        for (let y = 0; y <= MAP_H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(MAP_W, y); ctx.stroke(); }

        if (evacZone.active) {
            ctx.beginPath();
            ctx.arc(evacZone.x, evacZone.y, evacZone.r, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
            ctx.fill();
            ctx.strokeStyle = '#22c55e';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.fillStyle = '#86efac';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('ЭВАКУАЦИЯ', evacZone.x, evacZone.y + 4);
        }

        for (const br of barrels) {
            ctx.beginPath();
            ctx.arc(br.x, br.y, br.r, 0, Math.PI * 2);
            ctx.fillStyle = thermal ? '#f97316' : '#dc2626';
            ctx.fill();
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 2;
            ctx.stroke();
        }

        for (const w of walls) {
            ctx.fillStyle = thermal ? '#0f172a' : '#1e293b';
            ctx.fillRect(w.x, w.y, w.w, w.h);
            ctx.strokeStyle = thermal ? '#1d4ed8' : '#334155';
            ctx.lineWidth = 2;
            ctx.strokeRect(w.x, w.y, w.w, w.h);
        }

        for (const e of enemies) {
            const visible = thermal || e.spotted > now || lineOfSight(player.x, player.y, e.x, e.y);
            if (!visible) continue;
            ctx.save();
            ctx.translate(e.x, e.y);
            ctx.fillStyle = thermal ? '#ffedd5' : (e.heavy ? '#991b1b' : '#ef4444');
            ctx.beginPath();
            ctx.arc(0, 0, e.r, 0, Math.PI * 2);
            ctx.fill();
            if (thermal) { ctx.shadowColor = '#f97316'; ctx.shadowBlur = 18; ctx.strokeStyle = '#f97316'; ctx.lineWidth = 3; ctx.stroke(); }
            ctx.rotate(e.angle);
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(6, -3, 16, 6);
            ctx.restore();
        }

        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.rotate(player.angle);
        ctx.fillStyle = thermal ? '#38bdf8' : '#22c55e';
        ctx.beginPath();
        ctx.arc(0, 0, player.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(8, -3, 18, 6);
        ctx.restore();
        if (drone) {
            ctx.save();
            ctx.translate(drone.x, drone.y);
            ctx.beginPath();
            ctx.arc(0, 0, 280, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
            ctx.stroke();
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(0, 0, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        for (const g of grenades) {
            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(g.x, g.y, 6, 0, Math.PI * 2);
            ctx.fill();
        }

        for (const b of bullets) {
            ctx.fillStyle = b.fromPlayer ? '#fde047' : '#fb7185';
            ctx.beginPath();
            ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2);
            ctx.fill();
        }

        for (const p of particles) {
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
        }

        ctx.restore();

        for (const st of [moveStick, aimStick]) {
            if (!st.active) continue;
            ctx.beginPath();
            ctx.arc(st.sx, st.sy, 44, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(st.sx + st.dx * 36, st.sy + st.dy * 36, 18, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(56,189,248,0.45)';
            ctx.fill();
        }

        requestAnimationFrame(() => { update(); draw(); });
    }

    document.querySelectorAll('.w-card').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.w-card').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedWeapon = btn.dataset.w;
        });
    });

    document.getElementById('btn-start').addEventListener('click', () => {
        TacAudio.init();
        document.getElementById('start-modal').style.display = 'none';
        sector = 1;
        player.hp = 100;
        buildSector(sector);
        running = true;
    });

    document.getElementById('btn-next').addEventListener('click', () => {
        document.getElementById('end-modal').style.display = 'none';
        sector++;
        if (sector === 1) player.hp = 100;
        buildSector(sector);
        running = true;
    });

    document.getElementById('btn-reload').addEventListener('click', triggerReload);
    document.getElementById('btn-grenade').addEventListener('click', throwGrenade);
    document.getElementById('btn-thermal').addEventListener('click', activateThermal);
    document.getElementById('btn-drone').addEventListener('click', launchDrone);

    window.addEventListener('keydown', e => {
        keys[e.code] = true;
        if (e.code === 'KeyR') triggerReload();
        if (e.code === 'KeyG') throwGrenade();
        if (e.code === 'KeyT') activateThermal();
        if (e.code === 'KeyF') launchDrone();
    });
    window.addEventListener('keyup', e => { keys[e.code] = false; });
    canvas.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
    canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
    window.addEventListener('mouseup', () => { mouse.down = false; });
    canvas.addEventListener('touchstart', e => {
        e.preventDefault();
        for (const t of e.changedTouches) {
            if (t.clientX < W / 2 && !moveStick.active) {
                moveStick.active = true; moveStick.id = t.identifier;
                moveStick.sx = t.clientX; moveStick.sy = t.clientY; moveStick.dx = 0; moveStick.dy = 0;
            } else if (t.clientX >= W / 2 && !aimStick.active) {
                aimStick.active = true; aimStick.id = t.identifier;
                aimStick.sx = t.clientX; aimStick.sy = t.clientY; aimStick.dx = 0; aimStick.dy = 0;
            }
        }
    }, { passive: false });

    canvas.addEventListener('touchmove', e => {
        e.preventDefault();
        for (const t of e.changedTouches) {
            for (const st of [moveStick, aimStick]) {
                if (st.active && st.id === t.identifier) {
                    const dx = t.clientX - st.sx, dy = t.clientY - st.sy, dist = Math.hypot(dx, dy);
                    st.dx = dist > 0 ? dx / Math.max(dist, 44) : 0;
                    st.dy = dist > 0 ? dy / Math.max(dist, 44) : 0;
                }
            }
        }
    }, { passive: false });

    const endTouch = e => {
        for (const t of e.changedTouches) {
            if (moveStick.id === t.identifier) { moveStick.active = false; moveStick.id = null; moveStick.dx = 0; moveStick.dy = 0; }
            if (aimStick.id === t.identifier) { aimStick.active = false; aimStick.id = null; aimStick.dx = 0; aimStick.dy = 0; }
        }
    };
    canvas.addEventListener('touchend', endTouch);
    canvas.addEventListener('touchcancel', endTouch);
    draw();
})();
