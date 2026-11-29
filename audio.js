const TacAudio = (() => {
    let ctx = null;
    let muted = false;

    function init() {
        if (!ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) ctx = new AC();
        }
        if (ctx && ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
    }

    function playNoise(duration, filterFreq, filterType, gainVal) {
        if (muted) return;
        init();
        if (!ctx) return;
        const bufSize = Math.floor(ctx.sampleRate * duration);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

        const src = ctx.createBufferSource();
        src.buffer = buf;

        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = filterFreq;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

        src.connect(gain);
        gain.connect(filter);
        filter.connect(ctx.destination);
        src.start();
    }

    function playTone(freqStart, freqEnd, duration, type, gainVal) {
        if (muted) return;
        init();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + duration);

        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);
    }

    return {
        init,
        shoot(weapon) {
            if (weapon === 'ar') {
                playNoise(0.09, 1400, 'bandpass', 0.22);
                playTone(180, 45, 0.08, 'sawtooth', 0.14);
            } else if (weapon === 'sg') {
                playNoise(0.22, 900, 'lowpass', 0.35);
                playTone(130, 32, 0.18, 'square', 0.2);
            } else {
                playNoise(0.28, 2200, 'highpass', 0.32);
                playTone(260, 40, 0.22, 'sawtooth', 0.22);
            }
        },
        enemyShoot() {
            playNoise(0.08, 1100, 'bandpass', 0.11);
        },
        reload() {
            playTone(320, 520, 0.09, 'triangle', 0.14);
            setTimeout(() => playTone(480, 680, 0.08, 'triangle', 0.14), 160);
        },
        explosion() {
            playNoise(0.55, 420, 'lowpass', 0.45);
            playTone(110, 24, 0.5, 'sawtooth', 0.3);
        },
        thermal() {
            playTone(240, 880, 0.25, 'sine', 0.16);
        },
        drone() {
            playTone(420, 640, 0.3, 'triangle', 0.14);
        },
        hit() {
            playTone(140, 55, 0.07, 'square', 0.15);
        }
    };
})();
