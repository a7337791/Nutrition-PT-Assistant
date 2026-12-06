/*
  analysis.js — InBody analysis engine (pure logic, no DOM).

  Two entry points:
    InbodyAnalysis.assess(record)            -> evaluation of ONE measurement
    InbodyAnalysis.compare(older, newer)     -> why the body changed between TWO measurements

  Everything is judged against the person's OWN data (age, sex, height, body composition)
  and against published references listed in REF / the "references" block shown in the UI.
  No number is ever called "good" only because it went down.

  Results are structured ({ k: messageKey, v: vars }) and translated by window.t (settings.js),
  so the same result can be shown on screen, printed, in Arabic or in English.

  Data available in inbody_records: age, gender, height, weight, body_fat (%), muscle_mass (kg),
  body_water (%), bmr, goal, measured_at and (optional) visceral_fat.
  Derived here: fat mass, lean (fat-free) mass, BMI, body water (kg), water / lean mass.
*/
(function (root) {
  'use strict';

  /* ---------------------------------------------------------------- helpers */

  var n = function (v) { var x = Number(v); return isFinite(x) ? x : 0; };
  var r1 = function (v) { return Math.round(v * 10) / 10; };
  var abs = Math.abs;
  var f1 = function (v) { return String(r1(v)); };

  // Signed number with 1 decimal, e.g. +1.2 / −0.3
  function sg(v, d) {
    var p = Math.pow(10, d == null ? 1 : d);
    var x = Math.round(v * p) / p;
    return (x > 0 ? '+' : x < 0 ? '−' : '') + abs(x);
  }

  function daysBetween(a, b) {
    var pa = String(a || '').slice(0, 10).split('-').map(Number);
    var pb = String(b || '').slice(0, 10).split('-').map(Number);
    if (pa.length !== 3 || pb.length !== 3 || pa.some(isNaN) || pb.some(isNaN)) return 0;
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }

  var RANK = { none: 0, good: 1, watch: 2, bad: 3 };
  function worst(a, b) { return RANK[b] > RANK[a] ? b : a; }

  /* ------------------------------------------------------------- references */

  var REF = {
    // WHO (2000) adult BMI classes
    bmi: { under: 18.5, over: 25, ob1: 30, ob2: 35, ob3: 40 },

    // Gallagher et al. 2000 (Am J Clin Nutr): healthy body-fat range by sex and age,
    // [lowest healthy %, first "high" %, first "obese" %]. Bands: a = 18-39, b = 40-59, c = 60+.
    fat: {
      male:   { a: [8, 20, 25],  b: [11, 22, 28], c: [13, 25, 30] },
      female: { a: [21, 33, 39], b: [23, 34, 40], c: [24, 36, 42] }
    },

    // Upper end of the "essential fat" range (ACE): below this is unsafe for most people.
    essential: { male: 5, female: 13 },

    // Water / fat-free mass is ~73% (Wang 1999) -> a personal reference, not a fixed % of weight.
    hydration: { okLow: 69, okHigh: 77, dataLow: 62, dataHigh: 86 },

    // InBody visceral fat level
    visceral: { high: 10, veryHigh: 15 },

    // Weekly rate, % of body weight
    rate: {
      loss: { slow: 0.25, ok: 1.0, fast: 1.5 },   // ACSM / NIH 0.5-1 %/week; slower protects muscle (Garthe 2011)
      gain: { slow: 0.1, ok: 0.5, fast: 1.0 }     // Iraki 2019 / Helms 2014: 0.25-0.5 %/week
    },

    // Measurement noise: changes smaller than this are not treated as real (BIA error)
    noise: { weightPct: 0.5, weightMin: 0.5, fatPct: 2, fatMin: 0.4, musclePct: 1, muscleMin: 0.3 },

    // Typical diet-induced loss is ~75% fat / ~25% fat-free mass (Heymsfield 2011).
    // lean share of the loss: up to leanOk = normal, leanOk..leanBad = mixed, above leanBad = mostly lean tissue.
    comp: { leanOk: 25, leanBad: 40, muscleBad: 25 },

    // Hydration shift (percentage points of body weight)
    hydShift: { moderate: 1.5, large: 3 },

    // Minimum time between measurements
    minDays: 7,
    reliableDays: 14
  };

  /* --------------------------------------------------------------- derivation */

  function derive(r) {
    r = r || {};

    var w = n(r.weight);
    var h = n(r.height);
    var bf = n(r.body_fat);
    var fat = w * bf / 100;
    var lean = w - fat;
    var waterPct = n(r.body_water);

    var visc = r.visceral_fat;
    visc = visc === null || visc === undefined || visc === '' ? null : n(visc);

    return {
      date: r.measured_at || '',
      age: n(r.age),
      gender: r.gender === 'male' || r.gender === 'female' ? r.gender : '',
      goal: r.goal || 'maintain',
      weight: w,
      height: h,
      bf: bf,
      fatMass: fat,
      leanMass: lean,
      muscle: n(r.muscle_mass),
      waterPct: waterPct,
      waterKg: w * waterPct / 100,
      leanHydration: lean > 0 ? (w * waterPct / 100) / lean * 100 : 0,
      bmr: n(r.bmr),
      bmi: h > 0 ? w / Math.pow(h / 100, 2) : 0,
      visceral: visc
    };
  }

  function bandOf(age) { return age >= 60 ? 'c' : age >= 40 ? 'b' : 'a'; }

  function bmiClass(bmi) {
    var b = REF.bmi;
    if (bmi < b.under) return { key: 'under', status: 'bad' };
    if (bmi < b.over) return { key: 'normal', status: 'good' };
    if (bmi < b.ob1) return { key: 'over', status: 'watch' };
    if (bmi < b.ob2) return { key: 'ob1', status: 'bad' };
    if (bmi < b.ob3) return { key: 'ob2', status: 'bad' };
    return { key: 'ob3', status: 'bad' };
  }

  function fatClass(d) {
    if (!d.gender || d.age < 18 || d.bf <= 0) return null;

    var band = REF.fat[d.gender][bandOf(d.age)];
    var ess = REF.essential[d.gender];
    var cat, status;

    if (d.bf < ess) { cat = 'vlow'; status = 'bad'; }
    else if (d.bf < band[0]) { cat = 'low'; status = 'watch'; }
    else if (d.bf < band[1]) { cat = 'ok'; status = 'good'; }
    else if (d.bf < band[2]) { cat = 'high'; status = 'watch'; }
    else { cat = 'obese'; status = 'bad'; }

    return { cat: cat, status: status, low: band[0], high: band[1] - 0.1, obese: band[2] };
  }

  function hydrationClass(d) {
    var h = d.leanHydration;
    var R = REF.hydration;
    if (!h || h < R.dataLow || h > R.dataHigh) return { cat: 'check', status: 'none' };
    if (h < R.okLow) return { cat: 'low', status: 'watch' };
    if (h > R.okHigh) return { cat: 'high', status: 'watch' };
    return { cat: 'ok', status: 'good' };
  }

  function visceralClass(v) {
    if (v === null) return null;
    if (v >= REF.visceral.veryHigh) return { cat: 'vhigh', status: 'bad' };
    if (v >= REF.visceral.high) return { cat: 'high', status: 'watch' };
    return { cat: 'ok', status: 'good' };
  }

  /* ------------------------------------------------------- single measurement */

  function assess(rec) {
    var d = derive(rec);
    var adult = d.age >= 18;
    var findings = [];
    var warns = [];
    var out = { rec: d, adult: adult, findings: findings, warns: warns, refs: ['an_ref_noise'] };

    if (d.weight <= 0 || d.height <= 0) {
      out.overall = 'none';
      return out;
    }

    // ---- data consistency ----
    if (d.muscle > d.leanMass * 1.02) warns.push({ k: 'an_warn_muscle', v: { m: f1(d.muscle), l: f1(d.leanMass) } });
    if (d.leanHydration && (d.leanHydration < REF.hydration.dataLow || d.leanHydration > REF.hydration.dataHigh)) {
      warns.push({ k: 'an_warn_water', v: { p: f1(d.leanHydration) } });
    }

    out.fatMass = d.fatMass;
    out.leanMass = d.leanMass;
    out.muscle = { kg: d.muscle, pct: d.weight > 0 ? d.muscle / d.weight * 100 : 0 };

    // BMR indicator (Katch-McArdle from this person's own lean mass)
    var expected = 370 + 21.6 * d.leanMass;
    out.bmr = { value: d.bmr, expected: expected, diffPct: d.bmr > 0 ? (d.bmr - expected) / expected * 100 : 0 };

    // hydration (personal: water relative to lean mass)
    out.water = { pct: d.waterPct, kg: d.waterKg, lean: d.leanHydration, cls: hydrationClass(d) };

    out.visceral = d.visceral === null ? null : Object.assign({ value: d.visceral }, visceralClass(d.visceral));

    if (!adult) {
      out.overall = 'none';
      findings.push({ k: 'an_f_minor', v: {}, s: 'none' });
      out.refs.push('an_ref_bmr');
      return out;
    }

    // ---- BMI + healthy weight range for THIS height ----
    var bc = bmiClass(d.bmi);
    var hM = d.height / 100;
    var wMin = REF.bmi.under * hM * hM;
    var wMax = (REF.bmi.over - 0.1) * hM * hM;
    var fc = fatClass(d);

    var muscular = d.bmi >= REF.bmi.over && !!fc && (fc.cat === 'ok' || fc.cat === 'low' || fc.cat === 'vlow');
    var rangeStatus = bc.status;
    if (muscular) rangeStatus = 'good';

    out.bmi = { value: d.bmi, cat: bc.key, status: bc.status };
    out.range = { min: wMin, max: wMax, status: rangeStatus, muscular: muscular };
    out.fat = fc ? { value: d.bf, cat: fc.cat, status: fc.status, low: fc.low, high: fc.high, obese: fc.obese } : null;

    out.refs.push('an_ref_bmi');

    if (d.bmi < REF.bmi.under) {
      findings.push({ k: 'an_f_range_below', v: { w: f1(d.weight), min: f1(wMin), max: f1(wMax), bmi: f1(d.bmi) }, s: 'bad' });
    } else if (d.bmi < REF.bmi.over) {
      findings.push({ k: 'an_f_range_in', v: { min: f1(wMin), max: f1(wMax), bmi: f1(d.bmi) }, s: 'good' });
    } else if (muscular) {
      findings.push({ k: 'an_f_range_muscular', v: { bmi: f1(d.bmi), min: f1(wMin), max: f1(wMax) }, s: 'good' });
    } else {
      findings.push({ k: 'an_f_range_above', v: { w: f1(d.weight), min: f1(wMin), max: f1(wMax), bmi: f1(d.bmi) }, s: bc.status });
    }

    if (fc) {
      out.refs.push('an_ref_fat');
      findings.push({
        k: 'an_f_fat_' + fc.cat,
        v: {
          v: f1(d.bf), lo: f1(fc.low), hi: f1(fc.high),
          sex: d.gender === 'male' ? 'M' : 'F', age: d.age
        },
        s: fc.status
      });
    }

    if (out.water.cls.cat !== 'check') {
      out.refs.push('an_ref_hyd');
      findings.push({ k: 'an_f_hyd_' + out.water.cls.cat, v: { p: f1(d.leanHydration) }, s: out.water.cls.status });
    }

    if (out.visceral) {
      out.refs.push('an_ref_visc');
      findings.push({ k: 'an_f_visc_' + out.visceral.cat, v: { v: f1(d.visceral) }, s: out.visceral.status });
    }

    out.refs.push('an_ref_bmr');
    findings.push({ k: 'an_f_bmr', v: { bmr: Math.round(d.bmr), exp: Math.round(expected) }, s: 'none' });

    if (d.age >= 60) findings.push({ k: 'an_f_senior', v: {}, s: 'none' });

    // ---- overall (worst of the health indicators that could be evaluated) ----
    var overall = 'none';
    overall = worst(overall, rangeStatus);
    if (fc) overall = worst(overall, fc.status);
    if (out.visceral) overall = worst(overall, out.visceral.status);
    out.overall = overall;

    // ---- goal check ----
    var fatOk = fc && (fc.cat === 'ok' || fc.cat === 'low' || fc.cat === 'vlow');
    var fatHigh = fc && (fc.cat === 'high' || fc.cat === 'obese');

    if (d.goal === 'lose') {
      if (d.bmi < REF.bmi.under || (fc && (fc.cat === 'vlow' || fc.cat === 'low'))) out.goalNote = { k: 'an_g_lose_below', v: {}, s: 'bad' };
      else if (fatOk && d.bmi < REF.bmi.over + 5 && !fatHigh) out.goalNote = { k: 'an_g_lose_done', v: {}, s: 'watch' };
      else if (fatHigh || d.bmi >= REF.bmi.over) out.goalNote = { k: 'an_g_lose_ok', v: {}, s: 'good' };
    } else if (d.goal === 'gain') {
      if (fatHigh) out.goalNote = { k: 'an_g_gain_fat', v: {}, s: 'watch' };
      else if (d.bmi < REF.bmi.under) out.goalNote = { k: 'an_g_gain_ok', v: {}, s: 'good' };
      else if (d.bmi >= REF.bmi.over && !muscular) out.goalNote = { k: 'an_g_gain_high', v: {}, s: 'watch' };
    } else if (fatHigh || d.bmi < REF.bmi.under) {
      out.goalNote = { k: 'an_g_maintain_off', v: {}, s: 'watch' };
    }

    return out;
  }

  /* ----------------------------------------------------------- weekly rate */

  function rateOf(dW, prevWeight, days, goal) {
    var weeks = days / 7;
    var conf = days < REF.minDays ? 'unclear' : days < REF.reliableDays ? 'provisional' : 'reliable';

    var kgWk = weeks > 0 ? dW / weeks : 0;
    var pctWk = weeks > 0 && prevWeight > 0 ? (dW / prevWeight * 100) / weeks : 0;

    var cat;
    var p = abs(pctWk);
    var band = dW < 0 ? REF.rate.loss : REF.rate.gain;

    if (conf === 'unclear') cat = 'unclear';
    else if (p < 0.05) cat = 'stable';
    else if (p < band.slow) cat = 'slow';
    else if (p <= band.ok) cat = 'ok';
    else if (p <= band.fast) cat = 'fast';
    else cat = 'excess';

    return { kgWk: kgWk, pctWk: pctWk, cat: cat, conf: conf, weeks: weeks, days: days, dir: dW < 0 ? 'loss' : 'gain' };
  }

  /* ---------------------------------------------------------- comparison */

  function compare(recA, recB) {
    var A = derive(recA);
    var B = derive(recB);

    if (A.weight <= 0 || B.weight <= 0) return { ok: false, k: 'an_err_data' };

    var days = daysBetween(A.date, B.date);
    if (days < 0) { var tmp = A; A = B; B = tmp; days = -days; }

    var goal = B.goal;

    var noise = REF.noise;
    var wThr = Math.max(noise.weightMin, A.weight * noise.weightPct / 100);
    var fThr = Math.max(noise.fatMin, A.fatMass * noise.fatPct / 100);
    var mThr = Math.max(noise.muscleMin, A.muscle * noise.musclePct / 100);

    var dW = B.weight - A.weight;
    var dFat = B.fatMass - A.fatMass;
    var dLean = B.leanMass - A.leanMass;
    var dMus = B.muscle - A.muscle;
    var dBF = B.bf - A.bf;
    var dWp = B.waterPct - A.waterPct;
    var dWk = B.waterKg - A.waterKg;
    var dBmr = B.bmr - A.bmr;
    var dBmi = B.bmi - A.bmi;
    var dVis = A.visceral !== null && B.visceral !== null ? B.visceral - A.visceral : null;

    var hydLevel = abs(dWp) >= REF.hydShift.large ? 'large' : abs(dWp) >= REF.hydShift.moderate ? 'moderate' : 'none';
    var waterDriven = hydLevel !== 'none' && abs(dWk) >= Math.max(1, 0.6 * abs(dW)) && abs(dFat) < 0.4 * abs(dW);

    var cur = assess(recB);
    var adult = B.age >= 18;
    var rate = rateOf(dW, A.weight, days, goal);

    var warns = [];
    var why = [];
    var needs = [];
    var status = 'none';
    var code = 'stable';
    var caveat = false;

    var lossKg = -dW;
    var gainKg = dW;
    var fatPct = 0;
    var leanPct = 0;
    var musPct = 0;
    var shares = null;

    if (abs(dW) >= 1) {
      // share of the weight change that came from fat vs. everything else (lean mass = weight - fat)
      fatPct = dFat / dW * 100;
      leanPct = dLean / dW * 100;
      musPct = dMus / dW * 100;
      shares = { fatPct: fatPct, leanPct: leanPct, musclePct: musPct, direction: dW < 0 ? 'loss' : 'gain' };
    }

    /* ---- classify what happened ---- */

    if (dW <= -wThr) {
      var leanLoss = -dLean;
      var lPct = leanLoss / lossKg * 100;
      var mPct = -dMus / lossKg * 100;
      var fPct = -dFat / lossKg * 100;

      var C = REF.comp;

      if (waterDriven) { code = 'water_loss'; status = 'watch'; }
      else if ((lPct >= C.leanBad && leanLoss >= 1.5 * mThr) || (mPct >= C.muscleBad && -dMus >= 1.5 * mThr)) {
        if (hydLevel !== 'none' && -dMus < 2 * mThr) { code = 'mixed_loss'; status = 'watch'; caveat = true; }
        else { code = 'muscle_loss'; status = 'bad'; }
      }
      else if ((lPct >= C.leanOk && leanLoss >= mThr) || -dMus >= mThr) { code = 'mixed_loss'; status = 'watch'; }
      else if (fPct >= 100 - C.leanOk) { code = 'fat_loss'; status = 'good'; }
      else { code = 'mixed_loss'; status = 'watch'; }

      // Already at / below the healthy limit: weight loss is not progress any more.
      var belowHealthy = adult && (cur.bmi && cur.bmi.cat === 'under' || (cur.fat && cur.fat.cat === 'vlow'));
      if (belowHealthy) { code = 'below_healthy'; status = 'bad'; }

      // goal check
      if (goal === 'gain' && code !== 'below_healthy') { status = worst(status, 'watch'); warns.push({ k: 'an_w_goal_gain', v: {} }); }
      if (goal === 'maintain' && lossKg >= A.weight * 0.02 && code !== 'below_healthy') { status = worst(status, 'watch'); warns.push({ k: 'an_w_goal_maintain', v: {} }); }

      // too-fast loss
      if (rate.cat === 'excess' && status === 'good') status = 'watch';
    }
    else if (dW >= wThr) {
      var fatShare = dFat / gainKg * 100;

      if (waterDriven) { code = 'water_gain'; status = 'watch'; }
      else if (dMus >= mThr && fatShare <= 50 && dBF <= 0.5) { code = 'lean_gain'; status = 'good'; }
      else if (dFat >= fThr && fatShare >= 70 && dBF > 0.5) {
        code = 'fat_gain';
        status = goal === 'gain' ? 'watch' : 'bad';
      }
      else {
        code = 'mixed_gain';
        status = goal === 'gain' && dMus >= 0 ? 'good' : 'watch';
        if (goal !== 'gain' && dFat >= fThr) status = 'watch';
      }

      if (adult && cur.fat && (cur.fat.cat === 'obese' || (cur.bmi && cur.bmi.value >= REF.bmi.ob1 && !cur.range.muscular)) && code !== 'lean_gain') {
        status = 'bad';
      }
      if (goal === 'lose' && code !== 'lean_gain') { status = worst(status, code === 'fat_gain' ? 'bad' : 'watch'); warns.push({ k: 'an_w_goal_lose', v: {} }); }

      if ((rate.cat === 'excess') && status === 'good') status = 'watch';
    }
    else {
      if (dFat <= -fThr && dMus >= mThr) { code = 'recomp'; status = 'good'; }
      else if (dFat <= -fThr && dLean > 0) { code = 'recomp'; status = hydLevel !== 'none' ? 'watch' : 'good'; }
      else if (dFat >= fThr && dMus <= -mThr) { code = 'unfav_recomp'; status = 'bad'; }
      else if (dFat >= fThr) { code = 'unfav_recomp'; status = 'watch'; }
      else {
        code = 'stable';
        status = (goal === 'lose' || goal === 'gain') && days >= REF.reliableDays ? 'watch' : 'none';
      }
    }

    /* ---- too short a period: not reliable ---- */
    var short = days < REF.minDays;
    if (short && code !== 'below_healthy') status = 'none';
    if (short && abs(dW) >= 2) warns.push({ k: 'an_w_short_big', v: { d: days, w: f1(abs(dW)) } });

    /* ---- what happened / why ---- */

    why.push({
      k: 'an_w_weight',
      v: { dir: dW < 0 ? 'down' : dW > 0 ? 'up' : 'flat', a: f1(abs(dW)), d: days, from: f1(A.weight), to: f1(B.weight) }
    });

    why.push({
      k: 'an_w_comp',
      v: { fat: sg(dFat), lean: sg(dLean), mus: sg(dMus) }
    });

    if (shares) {
      why.push({
        k: shares.direction === 'loss' ? 'an_w_share_loss' : 'an_w_share_gain',
        v: { fat: Math.round(fatPct), lean: Math.round(leanPct) }
      });
    }

    why.push({ k: 'an_w_bf', v: { from: f1(A.bf), to: f1(B.bf), d: sg(dBF) } });

    if (hydLevel !== 'none') {
      why.push({ k: 'an_w_water_' + hydLevel, v: { from: f1(A.waterPct), to: f1(B.waterPct), d: sg(dWp), kg: sg(dWk) } });
    } else {
      why.push({ k: 'an_w_water_none', v: { from: f1(A.waterPct), to: f1(B.waterPct) } });
    }

    if (caveat) why.push({ k: 'an_w_water_caveat', v: {} });

    // BMR: an indicator, expected to follow lean mass (about 21.6 kcal per kg, Katch-McArdle)
    var expectedD = 21.6 * dLean;
    var bmrOff = dBmr - expectedD;
    var bmrK = 'an_w_bmr_ok';
    if (abs(dBmr) < 20) bmrK = 'an_w_bmr_flat';
    else if (bmrOff <= -Math.max(40, A.bmr * 0.03)) bmrK = 'an_w_bmr_drop';
    else if (dBmr > 0 && dLean > 0) bmrK = 'an_w_bmr_up';
    why.push({ k: bmrK, v: { from: Math.round(A.bmr), to: Math.round(B.bmr), d: sg(dBmr, 0) } });

    if (dVis !== null && dVis !== 0) why.push({ k: dVis < 0 ? 'an_w_visc_down' : 'an_w_visc_up', v: { d: sg(dVis, 0), from: f1(A.visceral), to: f1(B.visceral) } });

    if (adult) {
      why.push({ k: 'an_w_bmi', v: { from: f1(A.bmi), to: f1(B.bmi), cls: cur.bmi ? cur.bmi.cat : '' } });
    }

    /* ---- is it appropriate? ---- */

    var fit = { k: 'an_fit_' + (status === 'good' ? 'yes' : status === 'bad' ? 'no' : status === 'watch' ? 'partial' : 'unclear'), v: {}, s: status };

    var rateNote = null;
    if (dW !== 0 && abs(dW) >= wThr) {
      rateNote = {
        k: 'an_r_line',
        v: { kg: sg(rate.kgWk, 2), pct: f1(abs(rate.pctWk)), cat: rate.cat }
      };
    }

    /* ---- needs ---- */

    var add = function (k, v) { if (!needs.some(function (x) { return x.k === k; })) needs.push({ k: k, v: v || {} }); };

    var pLo = Math.round(1.8 * B.weight);
    var pHi = Math.round(2.2 * B.weight);
    var slowLo = r1(B.weight * 0.005);
    var slowHi = r1(B.weight * 0.01);

    switch (code) {
      case 'fat_loss':
        add('an_n_keep');
        if (rate.cat === 'slow' && goal === 'lose') add('an_n_activity');
        break;
      case 'mixed_loss':
        add('an_n_protein', { lo: pLo, hi: pHi });
        add('an_n_train');
        break;
      case 'muscle_loss':
        add('an_n_slow', { lo: slowLo, hi: slowHi });
        add('an_n_protein', { lo: pLo, hi: pHi });
        add('an_n_train');
        add('an_n_calories_up');
        break;
      case 'water_loss':
      case 'water_gain':
        add('an_n_hydration');
        add('an_n_remeasure');
        break;
      case 'lean_gain':
      case 'recomp':
        add('an_n_keep');
        break;
      case 'fat_gain':
        add('an_n_calories_down');
        add('an_n_activity');
        break;
      case 'mixed_gain':
        if (goal === 'gain') add('an_n_keep_monitor'); else add('an_n_calories_down');
        add('an_n_train');
        break;
      case 'unfav_recomp':
        add('an_n_protein', { lo: pLo, hi: pHi });
        add('an_n_train');
        add('an_n_calories_review');
        break;
      case 'below_healthy':
        add('an_n_stop_loss');
        add('an_n_protein', { lo: pLo, hi: pHi });
        add('an_n_refer');
        break;
      default:
        if (goal === 'lose') { add('an_n_calories_review'); add('an_n_activity'); }
        else if (goal === 'gain') { add('an_n_calories_up'); add('an_n_train'); }
        else add('an_n_keep');
    }

    if (dW < 0 && (rate.cat === 'fast' || rate.cat === 'excess') && !short && !waterDriven) add('an_n_slow', { lo: slowLo, hi: slowHi });
    if (hydLevel !== 'none') { add('an_n_hydration'); add('an_n_remeasure'); }
    if (short) add('an_n_wait');
    if (B.age >= 50 && (code === 'muscle_loss' || code === 'mixed_loss')) add('an_n_muscle_focus');
    if (cur.visceral && cur.visceral.cat !== 'ok') add('an_n_visceral');
    if (cur.goalNote && cur.goalNote.k === 'an_g_lose_done' && (code === 'fat_loss' || code === 'mixed_loss')) add('an_n_maintain');
    if (adult && cur.fat && cur.fat.cat === 'vlow') add('an_n_refer');
    if (goal === 'gain' && dW < 0 && code !== 'below_healthy') add('an_n_calories_up');

    if (short && code !== 'below_healthy') {
      needs = [];
      add('an_n_wait');
      add('an_n_remeasure');
    }

    /* ---- table rows (with a per-row status, always relative to context) ---- */

    var rows = [
      { key: 'weight', from: A.weight, to: B.weight, d: dW, unit: 'kg', dec: 1,
        s: abs(dW) >= wThr ? status : 'none' },
      { key: 'fatMass', from: A.fatMass, to: B.fatMass, d: dFat, unit: 'kg', dec: 1,
        s: dFat <= -fThr ? 'good' : dFat >= fThr ? (goal === 'gain' ? 'watch' : 'bad') : 'none' },
      { key: 'bf', from: A.bf, to: B.bf, d: dBF, unit: '%', dec: 1,
        s: dBF <= -0.5 ? 'good' : dBF >= 0.5 ? (goal === 'gain' ? 'watch' : 'bad') : 'none' },
      { key: 'lean', from: A.leanMass, to: B.leanMass, d: dLean, unit: 'kg', dec: 1,
        s: dLean >= mThr ? 'good' : dLean <= -mThr ? (code === 'muscle_loss' ? 'bad' : 'watch') : 'none' },
      { key: 'muscle', from: A.muscle, to: B.muscle, d: dMus, unit: 'kg', dec: 1,
        s: dMus >= mThr ? 'good' : dMus <= -2 * mThr ? 'bad' : dMus <= -mThr ? 'watch' : 'none' },
      { key: 'waterPct', from: A.waterPct, to: B.waterPct, d: dWp, unit: '%', dec: 1,
        s: hydLevel === 'none' ? 'none' : 'watch' },
      { key: 'waterKg', from: A.waterKg, to: B.waterKg, d: dWk, unit: 'kg', dec: 1, s: 'none' },
      { key: 'bmi', from: A.bmi, to: B.bmi, d: dBmi, unit: '', dec: 1, s: 'none' },
      { key: 'bmr', from: A.bmr, to: B.bmr, d: dBmr, unit: 'kcal', dec: 0,
        s: bmrK === 'an_w_bmr_drop' ? 'watch' : dBmr >= 20 && dLean > 0 ? 'good' : 'none' }
    ];

    if (dVis !== null) {
      rows.push({ key: 'visceral', from: A.visceral, to: B.visceral, d: dVis, unit: '', dec: 0,
        s: dVis <= -1 ? 'good' : dVis >= 1 ? 'bad' : 'none' });
    }

    return {
      ok: true,
      from: A,
      to: B,
      days: days,
      goal: goal,
      code: code,
      status: status,
      head: { k: 'an_v_' + code, v: {}, note: short ? { k: 'an_v_short', v: { d: days } } : null },
      shortPeriod: short,
      fit: fit,
      rate: rate,
      rateNote: rateNote,
      hydration: { level: hydLevel, dPct: dWp, dKg: dWk, waterDriven: waterDriven },
      shares: shares,
      why: why,
      needs: needs,
      warns: warns.concat(cur.warns || []),
      rows: rows,
      current: cur,
      thresholds: { weight: wThr, fat: fThr, muscle: mThr },
      refs: ['an_ref_comp', 'an_ref_rate', 'an_ref_noise', 'an_ref_protein', 'an_ref_bmr', 'an_ref_hyd']
        .concat(cur.refs || []).filter(function (k, i, arr) { return arr.indexOf(k) === i; })
    };
  }

  /* --------------------------------------------------------------- messages */

  var MSG = {
    ar: {
      an_title: 'INBODY ANALYSIS',
      an_status_good: 'جيد',
      an_status_watch: 'يحتاج متابعة',
      an_status_bad: 'يحتاج تدخل',
      an_status_none: 'غير محسوم',

      an_bmi_under: 'نحافة', an_bmi_normal: 'طبيعي', an_bmi_over: 'زيادة وزن',
      an_bmi_ob1: 'سمنة درجة 1', an_bmi_ob2: 'سمنة درجة 2', an_bmi_ob3: 'سمنة درجة 3',
      an_fat_vlow: 'أقل من الحد الآمن', an_fat_low: 'منخفضة (مستوى رياضي)', an_fat_ok: 'ضمن الصحي',
      an_fat_high: 'مرتفعة', an_fat_obese: 'مرتفعة جدًا',
      an_hyd_low: 'منخفضة', an_hyd_ok: 'طبيعية', an_hyd_high: 'مرتفعة', an_hyd_check: 'راجع القيم',
      an_visc_ok: 'طبيعي', an_visc_high: 'مرتفع', an_visc_vhigh: 'مرتفع جدًا',

      an_f_minor: 'عمر العميل أقل من 18 سنة: معايير BMI ونسبة الدهون المستخدمة هنا خاصة بالبالغين، لذلك لم يصدر حكم على الوزن أو الدهون. تُعرض القيم فقط.',
      an_f_range_below: 'الوزن ({w} كجم) أقل من النطاق الصحي لطوله ({min}–{max} كجم) — BMI {bmi}. أي نزول إضافي غير مناسب.',
      an_f_range_in: 'الوزن ضمن النطاق الصحي لطوله ({min}–{max} كجم) — BMI {bmi}.',
      an_f_range_above: 'الوزن ({w} كجم) أعلى من النطاق الصحي لطوله ({min}–{max} كجم) — BMI {bmi}.',
      an_f_range_muscular: 'BMI ({bmi}) أعلى من الحد الأعلى للطبيعي، لكن نسبة الدهون ضمن الصحي أو أقل: الأرجح أن السبب كتلة عضلية مرتفعة، لذلك لا يُعامل الوزن ({min}–{max} كجم) كزيادة.',
      an_f_fat_vlow: 'نسبة الدهون {v}% أقل من الحد الآمن — النطاق الصحي التقريبي لهذا العمر والجنس {lo}–{hi}%.',
      an_f_fat_low: 'نسبة الدهون {v}% أقل من النطاق الصحي العام ({lo}–{hi}%) — مستوى رياضي لا يناسب الاستمرار عليه للجميع.',
      an_f_fat_ok: 'نسبة الدهون {v}% ضمن النطاق الصحي لهذا العمر والجنس ({lo}–{hi}%).',
      an_f_fat_high: 'نسبة الدهون {v}% أعلى من النطاق الصحي لهذا العمر والجنس ({lo}–{hi}%).',
      an_f_fat_obese: 'نسبة الدهون {v}% مرتفعة جدًا مقارنة بالنطاق الصحي لهذا العمر والجنس ({lo}–{hi}%).',
      an_f_hyd_ok: 'المياه بالنسبة للكتلة الخالية من الدهون {p}% — طبيعي (≈73%).',
      an_f_hyd_low: 'المياه بالنسبة للكتلة الخالية من الدهون {p}% — أقل من المعتاد (≈73%): راجع الترطيب وظروف القياس.',
      an_f_hyd_high: 'المياه بالنسبة للكتلة الخالية من الدهون {p}% — أعلى من المعتاد (≈73%): قد يدل على احتباس سوائل أو اختلاف ظروف القياس.',
      an_f_visc_ok: 'الدهون الحشوية (مستوى {v}) طبيعية.',
      an_f_visc_high: 'الدهون الحشوية (مستوى {v}) مرتفعة.',
      an_f_visc_vhigh: 'الدهون الحشوية (مستوى {v}) مرتفعة جدًا — يُنصح بمراجعة مختص.',
      an_f_bmr: 'معدل الأيض الأساسي BMR = {bmr} kcal، والمتوقع من الكتلة الخالية من الدهون لديه ≈ {exp} kcal. BMR مؤشر وليس هدفًا بحد ذاته.',
      an_f_senior: 'في هذه المرحلة العمرية يكون الحفاظ على الكتلة العضلية أولوية أثناء أي نزول في الوزن.',
      an_g_lose_below: 'الهدف المسجّل «خسارة الدهون» لكن المؤشرات الحالية عند أو تحت الحد الصحي: يُنصح بإيقاف النزول.',
      an_g_lose_done: 'الهدف «خسارة الدهون» لكن المؤشرات ضمن الصحي: فكّر في المحافظة أو إعادة تكوين الجسم بدل مواصلة النزول.',
      an_g_lose_ok: 'الهدف «خسارة الدهون» مناسب لمؤشرات هذا القياس.',
      an_g_gain_fat: 'الهدف «زيادة» لكن الدهون أعلى من الصحي: الأنسب إعادة تكوين (دهون ↓ عضلات ↑) قبل زيادة الوزن.',
      an_g_gain_ok: 'الهدف «زيادة» مناسب: الوزن أقل من النطاق الصحي.',
      an_g_gain_high: 'الهدف «زيادة» مع وزن أعلى من النطاق الصحي: تأكد أن الزيادة عضلية.',
      an_g_maintain_off: 'الهدف «محافظة» لكن المؤشرات خارج الصحي: راجع الهدف.',
      an_warn_muscle: 'كتلة العضلات ({m} كجم) أكبر من الكتلة الخالية من الدهون المحسوبة ({l} كجم): راجع إدخال الوزن أو نسبة الدهون أو العضلات.',
      an_warn_water: 'نسبة المياه إلى الكتلة الخالية من الدهون ({p}%) بعيدة عن المعتاد: راجع إدخال نسبة المياه أو الدهون.',
      an_err_data: 'بيانات الوزن ناقصة في أحد القياسين.',

      an_v_fat_loss: 'نزول جيد الجودة: معظم الفقد من الدهون مع الحفاظ على الكتلة العضلية.',
      an_v_mixed_loss: 'نزول مقبول لكن جزءًا من الفقد من الكتلة الخالية من الدهون — يحتاج حماية العضلات.',
      an_v_muscle_loss: 'تنبيه: جزء كبير من النزول من العضلات / الكتلة الخالية من الدهون — النزول بهذا الشكل غير مناسب.',
      an_v_water_loss: 'نزول الوزن غالبًا سوائل وليس دهونًا — لا يُعد تقدمًا حقيقيًا بعد.',
      an_v_lean_gain: 'زيادة وزن إيجابية: عضلات أكثر مع ثبات أو انخفاض نسبة الدهون.',
      an_v_fat_gain: 'زيادة الوزن في معظمها دهون.',
      an_v_mixed_gain: 'زيادة مختلطة (عضلات + دهون).',
      an_v_water_gain: 'زيادة الوزن غالبًا احتباس سوائل وليست دهونًا أو عضلات.',
      an_v_recomp: 'إعادة تكوين جيدة: الدهون أقل والعضلات أكثر مع ثبات الوزن تقريبًا.',
      an_v_stable: 'الوزن والتركيب ثابتان تقريبًا (ضمن خطأ القياس).',
      an_v_unfav_recomp: 'تغير غير مناسب في التركيب: دهون أكثر و/أو عضلات أقل مع ثبات الوزن.',
      an_v_below_healthy: 'الوزن أو الدهون الآن عند أو دون الحد الصحي — لا يُعد النزول تقدمًا.',
      an_v_short: 'الفترة بين القياسين {d} يومًا فقط (أقل من أسبوع): التفسير مبدئي ولا يصلح لتغيير الخطة.',

      an_w_weight: 'الوزن {dir}: {a} كجم خلال {d} يومًا ({from} ← {to} كجم).',
      an_w_comp: 'التركيب: الدهون {fat} كجم، الكتلة الخالية من الدهون {lean} كجم (منها العضلات {mus} كجم).',
      an_w_share_loss: 'من إجمالي النزول: {fat}% دهون و{lean}% كتلة خالية من الدهون.',
      an_w_share_gain: 'من إجمالي الزيادة: {fat}% دهون و{lean}% كتلة خالية من الدهون.',
      an_w_bf: 'نسبة الدهون: {from}% ← {to}% ({d} نقطة).',
      an_w_water_none: 'المياه: {from}% ← {to}% — لا تغير جوهري، فلا يُفسَّر تغير الوزن بالسوائل.',
      an_w_water_moderate: 'المياه: {from}% ← {to}% ({d} نقطة، {kg} كجم) — تغير متوسط، جزء من تغير الوزن قد يكون سوائل.',
      an_w_water_large: 'المياه: {from}% ← {to}% ({d} نقطة، {kg} كجم) — تغير كبير: لا يُفسَّر تغير الوزن كله كتغير حقيقي في الدهون.',
      an_w_water_caveat: 'بسبب تغير المياه، قد يكون جزء من نقص الكتلة الخالية من الدهون سوائل وليس عضلات.',
      an_w_bmr_flat: 'BMR: {from} ← {to} kcal — شبه ثابت.',
      an_w_bmr_ok: 'BMR: {from} ← {to} kcal ({d}) — متوافق مع تغير الكتلة الخالية من الدهون.',
      an_w_bmr_up: 'BMR: {from} ← {to} kcal ({d}) — ارتفاع متوافق مع زيادة الكتلة الخالية من الدهون.',
      an_w_bmr_drop: 'BMR: {from} ← {to} kcal ({d}) — انخفاض أكبر من المتوقع من تغير الكتلة الخالية: راجع حدة العجز الحراري وظروف القياس.',
      an_w_visc_down: 'الدهون الحشوية: {from} ← {to} ({d}) — تحسن.',
      an_w_visc_up: 'الدهون الحشوية: {from} ← {to} ({d}) — ارتفاع.',
      an_w_bmi: 'BMI: {from} ← {to}.',
      an_w_goal_gain: 'الهدف المسجّل «زيادة» بينما الوزن انخفض.',
      an_w_goal_lose: 'الهدف المسجّل «خسارة الدهون» بينما الوزن ارتفع.',
      an_w_goal_maintain: 'الهدف المسجّل «محافظة» بينما نزل الوزن أكثر من 2%.',
      an_w_short_big: 'تغير {w} كجم خلال {d} أيام فقط: غالبًا سوائل/جليكوجين أو اختلاف ظروف القياس.',

      an_fit_yes: 'نعم — التغيير مناسب حسب مؤشرات هذا العميل.',
      an_fit_partial: 'جزئيًا — التغيير مقبول لكنه يحتاج تعديلًا (انظر التوصيات).',
      an_fit_no: 'لا — التغيير غير مناسب بحسب المؤشرات (انظر التوصيات).',
      an_fit_unclear: 'غير محسوم — لا تكفي البيانات أو الفترة للحكم.',

      an_r_line: 'معدل التغير: {kg} كجم/أسبوع ({pct}% من وزن الجسم أسبوعيًا) — ',
      an_rc_slow: 'بطيء', an_rc_ok: 'مناسب', an_rc_fast: 'سريع نسبيًا', an_rc_excess: 'سريع بشكل مبالغ فيه',
      an_rc_stable: 'ثابت', an_rc_unclear: 'غير واضح بسبب قصر الفترة الزمنية',
      an_rconf_provisional: 'الفترة أقل من أسبوعين: المعدل مبدئي.',
      an_rconf_unclear: 'الفترة أقل من أسبوع: تذبذب السوائل يجعل المعدل غير موثوق.',
      an_rconf_reliable: '',

      an_n_keep: 'الاستمرار على نفس النظام الحالي مع إعادة القياس بعد 2–4 أسابيع.',
      an_n_keep_monitor: 'الاستمرار مع مراقبة نسبة الدهون في القياس القادم حتى لا تزيد أسرع من العضلات.',
      an_n_protein: 'رفع البروتين إلى 1.8–2.2 جم/كجم ({lo}–{hi} جم يوميًا تقريبًا) موزعًا على الوجبات.',
      an_n_train: 'التركيز على تمارين المقاومة (أحمال تصاعدية) للحفاظ على الكتلة العضلية.',
      an_n_slow: 'تقليل سرعة النزول إلى ≈ {lo}–{hi} كجم/أسبوع (0.5–1% من وزن الجسم) بتخفيف العجز الحراري تدريجيًا.',
      an_n_calories_up: 'مراجعة السعرات: رفعها قليلًا (≈ 150–250 kcal) مع متابعة الاتجاه.',
      an_n_calories_down: 'مراجعة السعرات: خفض الفائض تدريجيًا وتثبيت الاستمرار على التمارين.',
      an_n_calories_review: 'مراجعة السعرات والالتزام بالخطة، ثم إعادة القياس بنفس الظروف.',
      an_n_activity: 'زيادة النشاط اليومي (خطوات / كارديو خفيف) بدل تقليل الطعام أكثر.',
      an_n_hydration: 'الاهتمام بالترطيب وتثبيت ظروف القياس (نفس الوقت، صائمًا أو بعد نفس المدة من آخر وجبة، بدون تمرين قبله).',
      an_n_remeasure: 'إعادة القياس بنفس الظروف قبل الحكم على الدهون والعضلات.',
      an_n_wait: 'الفترة بين القياسين قصيرة: انتظر أسبوعين على الأقل قبل تغيير الخطة.',
      an_n_stop_loss: 'إيقاف النزول والانتقال للمحافظة أو زيادة تدريجية للوصول إلى النطاق الصحي.',
      an_n_refer: 'يُنصح بمراجعة مختص (طبيب/أخصائي تغذية) لتقييم الحالة.',
      an_n_muscle_focus: 'في هذا العمر يكون الحفاظ على العضلات أهم من سرعة النزول.',
      an_n_visceral: 'الدهون الحشوية أعلى من الطبيعي: النشاط الهوائي المنتظم وتقليل السعرات الزائدة يفيدان.',
      an_n_maintain: 'المؤشرات ضمن الصحي: فكّر في مرحلة محافظة أو إعادة تكوين بدل مواصلة العجز.',

      an_ref_noise: 'حدود الضجيج: تغير الوزن الأقل من 0.5% من وزن الجسم (لا يقل عن 0.5 كجم)، والدهون الأقل من 2% من كتلة الدهون، والعضلات الأقل من 1% تُعد ضمن خطأ القياس ولا تُعتبر تغيرًا حقيقيًا.',
      an_ref_comp: 'تركيب النزول: المعتاد أثناء الحمية ≈ 75% دهون و25% كتلة خالية من الدهون (Heymsfield 2011). أكثر من 25% يُعد نزولًا مختلطًا، وأكثر من 40% (أو خسارة عضلات واضحة) يُعد نزولًا غير مناسب.',
      an_ref_bmi: 'BMI: تصنيف منظمة الصحة العالمية للبالغين (18.5 / 25 / 30 / 35 / 40). النطاق الصحي للوزن = BMI 18.5–24.9 × مربع الطول، ولا يُطبَّق الحد الأعلى إذا كانت نسبة الدهون ضمن الصحي (كتلة عضلية).',
      an_ref_fat: 'نسبة الدهون: نطاقات Gallagher وآخرين 2000 (Am J Clin Nutr) حسب الجنس والفئة العمرية (18–39، 40–59، 60+) مقابل BMI 18.5–24.9، وحد الدهون الضروري (ACE).',
      an_ref_rate: 'معدل التغير: النزول 0.5–1% من وزن الجسم أسبوعيًا (ACSM / NIH) — والأبطأ أفضل للحفاظ على العضلات (Garthe 2011). الزيادة 0.25–0.5% أسبوعيًا (Iraki 2019 / Helms 2014).',
      an_ref_hyd: 'المياه: تُقارن بالكتلة الخالية من الدهون للشخص نفسه (≈73%، Wang 1999)، وتغير المياه ≥1.5 نقطة يُعتبر تغيرًا مؤثرًا على تفسير الوزن.',
      an_ref_visc: 'الدهون الحشوية (InBody): المستوى 1–9 طبيعي، 10–14 مرتفع، 15 فأكثر مرتفع جدًا.',
      an_ref_bmr: 'BMR: مؤشر يُقارن بالمتوقع من الكتلة الخالية من الدهون (Katch-McArdle: 370 + 21.6 × الكتلة الخالية) وليس هدفًا لخسارة الوزن.',
      an_ref_protein: 'البروتين 1.6–2.2 جم/كجم لحماية العضلات أثناء العجز الحراري (Morton 2018 / ISSN 2017).'
    },

    en: {
      an_title: 'INBODY ANALYSIS',
      an_status_good: 'Good',
      an_status_watch: 'Needs follow-up',
      an_status_bad: 'Needs action',
      an_status_none: 'Inconclusive',

      an_bmi_under: 'Underweight', an_bmi_normal: 'Normal', an_bmi_over: 'Overweight',
      an_bmi_ob1: 'Obesity class 1', an_bmi_ob2: 'Obesity class 2', an_bmi_ob3: 'Obesity class 3',
      an_fat_vlow: 'Below the safe limit', an_fat_low: 'Low (athletic level)', an_fat_ok: 'Within healthy range',
      an_fat_high: 'High', an_fat_obese: 'Very high',
      an_hyd_low: 'Low', an_hyd_ok: 'Normal', an_hyd_high: 'High', an_hyd_check: 'Check values',
      an_visc_ok: 'Normal', an_visc_high: 'High', an_visc_vhigh: 'Very high',

      an_f_minor: 'The client is under 18: the BMI and body-fat references used here are adult references, so no verdict is given on weight or fat. Values are shown only.',
      an_f_range_below: 'Weight ({w} kg) is below the healthy range for this height ({min}–{max} kg) — BMI {bmi}. Any further loss is not appropriate.',
      an_f_range_in: 'Weight is within the healthy range for this height ({min}–{max} kg) — BMI {bmi}.',
      an_f_range_above: 'Weight ({w} kg) is above the healthy range for this height ({min}–{max} kg) — BMI {bmi}.',
      an_f_range_muscular: 'BMI ({bmi}) is above the normal upper limit, but body fat is within the healthy range or lower: most likely high muscle mass, so weight is not treated as excess ({min}–{max} kg).',
      an_f_fat_vlow: 'Body fat {v}% is below the safe limit — approximate healthy range for this age and sex is {lo}–{hi}%.',
      an_f_fat_low: 'Body fat {v}% is below the general healthy range ({lo}–{hi}%) — an athletic level not suitable to sustain for everyone.',
      an_f_fat_ok: 'Body fat {v}% is within the healthy range for this age and sex ({lo}–{hi}%).',
      an_f_fat_high: 'Body fat {v}% is above the healthy range for this age and sex ({lo}–{hi}%).',
      an_f_fat_obese: 'Body fat {v}% is very high compared with the healthy range for this age and sex ({lo}–{hi}%).',
      an_f_hyd_ok: 'Water relative to lean mass is {p}% — normal (≈73%).',
      an_f_hyd_low: 'Water relative to lean mass is {p}% — lower than usual (≈73%): check hydration and measurement conditions.',
      an_f_hyd_high: 'Water relative to lean mass is {p}% — higher than usual (≈73%): may indicate fluid retention or different measurement conditions.',
      an_f_visc_ok: 'Visceral fat (level {v}) is normal.',
      an_f_visc_high: 'Visceral fat (level {v}) is high.',
      an_f_visc_vhigh: 'Visceral fat (level {v}) is very high — a specialist review is advised.',
      an_f_bmr: 'BMR = {bmr} kcal; expected from this person’s lean mass ≈ {exp} kcal. BMR is an indicator, not a goal in itself.',
      an_f_senior: 'At this age, preserving muscle mass is a priority during any weight loss.',
      an_g_lose_below: 'The recorded goal is “lose fat” but current indicators are at or below the healthy limit: stopping the loss is advised.',
      an_g_lose_done: 'The goal is “lose fat” but the indicators are already healthy: consider maintenance or body recomposition instead of continuing to cut.',
      an_g_lose_ok: 'The “lose fat” goal fits this measurement.',
      an_g_gain_fat: 'The goal is “gain” but body fat is above the healthy range: recomposition (fat ↓, muscle ↑) is more suitable before gaining weight.',
      an_g_gain_ok: 'The “gain” goal fits: weight is below the healthy range.',
      an_g_gain_high: 'The goal is “gain” with weight above the healthy range: make sure the gain is muscle.',
      an_g_maintain_off: 'The goal is “maintain” but indicators are outside the healthy range: review the goal.',
      an_warn_muscle: 'Muscle mass ({m} kg) is larger than the calculated lean mass ({l} kg): check the entered weight, body fat or muscle values.',
      an_warn_water: 'Water relative to lean mass ({p}%) is far from usual: check the entered water or body-fat values.',
      an_err_data: 'Weight data is missing in one of the two measurements.',

      an_v_fat_loss: 'High-quality loss: most of the loss is fat while muscle is preserved.',
      an_v_mixed_loss: 'Acceptable loss, but part of it is lean mass — muscle needs protecting.',
      an_v_muscle_loss: 'Warning: a large part of the loss is muscle / lean mass — this pace and method is not appropriate.',
      an_v_water_loss: 'The weight drop is mostly fluid, not fat — not real progress yet.',
      an_v_lean_gain: 'Positive gain: more muscle with stable or lower body fat.',
      an_v_fat_gain: 'Most of the weight gain is fat.',
      an_v_mixed_gain: 'Mixed gain (muscle + fat).',
      an_v_water_gain: 'The weight gain is mostly fluid retention, not fat or muscle.',
      an_v_recomp: 'Good recomposition: less fat and more muscle with roughly stable weight.',
      an_v_stable: 'Weight and composition are roughly stable (within measurement error).',
      an_v_unfav_recomp: 'Unfavourable composition change: more fat and/or less muscle at stable weight.',
      an_v_below_healthy: 'Weight or body fat is now at or below the healthy limit — further loss is not progress.',
      an_v_short: 'Only {d} days between the two measurements (under a week): the reading is provisional and should not drive plan changes.',

      an_w_weight: 'Weight {dir}: {a} kg over {d} days ({from} → {to} kg).',
      an_w_comp: 'Composition: fat {fat} kg, lean mass {lean} kg (of which muscle {mus} kg).',
      an_w_share_loss: 'Of the total loss: {fat}% fat and {lean}% lean mass.',
      an_w_share_gain: 'Of the total gain: {fat}% fat and {lean}% lean mass.',
      an_w_bf: 'Body fat: {from}% → {to}% ({d} points).',
      an_w_water_none: 'Water: {from}% → {to}% — no relevant change, so fluid does not explain the weight change.',
      an_w_water_moderate: 'Water: {from}% → {to}% ({d} points, {kg} kg) — moderate change; part of the weight change may be fluid.',
      an_w_water_large: 'Water: {from}% → {to}% ({d} points, {kg} kg) — large change: the whole weight change cannot be read as real fat change.',
      an_w_water_caveat: 'Because water changed, part of the lean-mass loss may be fluid rather than muscle.',
      an_w_bmr_flat: 'BMR: {from} → {to} kcal — almost unchanged.',
      an_w_bmr_ok: 'BMR: {from} → {to} kcal ({d}) — consistent with the change in lean mass.',
      an_w_bmr_up: 'BMR: {from} → {to} kcal ({d}) — rise consistent with more lean mass.',
      an_w_bmr_drop: 'BMR: {from} → {to} kcal ({d}) — drop larger than expected from the lean-mass change: review deficit size and measurement conditions.',
      an_w_visc_down: 'Visceral fat: {from} → {to} ({d}) — improved.',
      an_w_visc_up: 'Visceral fat: {from} → {to} ({d}) — increased.',
      an_w_bmi: 'BMI: {from} → {to}.',
      an_w_goal_gain: 'The recorded goal is “gain” while weight dropped.',
      an_w_goal_lose: 'The recorded goal is “lose fat” while weight went up.',
      an_w_goal_maintain: 'The recorded goal is “maintain” while weight dropped by more than 2%.',
      an_w_short_big: 'A change of {w} kg in only {d} days: most likely fluid/glycogen or different measurement conditions.',

      an_fit_yes: 'Yes — the change is appropriate for this client’s indicators.',
      an_fit_partial: 'Partly — acceptable but needs adjustment (see recommendations).',
      an_fit_no: 'No — the change is not appropriate given the indicators (see recommendations).',
      an_fit_unclear: 'Inconclusive — not enough data or time to judge.',

      an_r_line: 'Rate of change: {kg} kg/week ({pct}% of body weight per week) — ',
      an_rc_slow: 'slow', an_rc_ok: 'appropriate', an_rc_fast: 'relatively fast', an_rc_excess: 'excessively fast',
      an_rc_stable: 'stable', an_rc_unclear: 'unclear because the period is too short',
      an_rconf_provisional: 'Period under two weeks: the rate is provisional.',
      an_rconf_unclear: 'Period under one week: fluid fluctuation makes the rate unreliable.',
      an_rconf_reliable: '',

      an_n_keep: 'Continue with the current approach and re-measure in 2–4 weeks.',
      an_n_keep_monitor: 'Continue, and watch body fat at the next measurement so it does not rise faster than muscle.',
      an_n_protein: 'Raise protein to 1.8–2.2 g/kg (≈ {lo}–{hi} g per day), spread across meals.',
      an_n_train: 'Focus on resistance training (progressive loading) to preserve muscle mass.',
      an_n_slow: 'Slow the loss to ≈ {lo}–{hi} kg/week (0.5–1% of body weight) by easing the calorie deficit gradually.',
      an_n_calories_up: 'Review calories: raise them slightly (≈ 150–250 kcal) and follow the trend.',
      an_n_calories_down: 'Review calories: reduce the surplus gradually and keep training consistently.',
      an_n_calories_review: 'Review calories and adherence to the plan, then re-measure under the same conditions.',
      an_n_activity: 'Increase daily activity (steps / light cardio) rather than cutting food further.',
      an_n_hydration: 'Pay attention to hydration and standardise measurement conditions (same time, same fasting duration, no exercise beforehand).',
      an_n_remeasure: 'Re-measure under the same conditions before judging fat and muscle.',
      an_n_wait: 'The interval between the two measurements is short: wait at least two weeks before changing the plan.',
      an_n_stop_loss: 'Stop the loss and move to maintenance or a gradual gain to return to the healthy range.',
      an_n_refer: 'A specialist review (physician / dietitian) is advised.',
      an_n_muscle_focus: 'At this age preserving muscle matters more than the speed of loss.',
      an_n_visceral: 'Visceral fat is above normal: regular aerobic activity and trimming excess calories help.',
      an_n_maintain: 'Indicators are within the healthy range: consider a maintenance or recomposition phase instead of continuing the deficit.',

      an_ref_noise: 'Noise limits: weight changes below 0.5% of body weight (at least 0.5 kg), fat changes below 2% of fat mass and muscle changes below 1% are treated as measurement error, not real change.',
      an_ref_comp: 'Loss composition: typical diet-induced loss is ≈ 75% fat and 25% fat-free mass (Heymsfield 2011). Above 25% lean is a mixed loss; above 40% (or clear muscle loss) is an inappropriate loss.',
      an_ref_bmi: 'BMI: WHO adult classes (18.5 / 25 / 30 / 35 / 40). Healthy weight = BMI 18.5–24.9 × height²; the upper limit is not applied when body fat is within the healthy range (muscle mass).',
      an_ref_fat: 'Body fat: Gallagher et al. 2000 (Am J Clin Nutr) ranges by sex and age band (18–39, 40–59, 60+) matched to BMI 18.5–24.9, and the essential-fat limit (ACE).',
      an_ref_rate: 'Rate of change: loss of 0.5–1% of body weight per week (ACSM / NIH); slower is better for keeping muscle (Garthe 2011). Gain of 0.25–0.5% per week (Iraki 2019 / Helms 2014).',
      an_ref_hyd: 'Water: compared with the person’s own lean mass (≈73%, Wang 1999); a water change of 1.5 points or more affects how the weight change is read.',
      an_ref_visc: 'Visceral fat (InBody): level 1–9 normal, 10–14 high, 15 and above very high.',
      an_ref_bmr: 'BMR: an indicator compared with the value expected from lean mass (Katch-McArdle: 370 + 21.6 × lean mass), not a weight-loss goal.',
      an_ref_protein: 'Protein of 1.6–2.2 g/kg protects muscle during a calorie deficit (Morton 2018 / ISSN 2017).'
    }
  };

  // Words used inside sentences
  MSG.ar.an_dir_down = 'انخفض'; MSG.ar.an_dir_up = 'ارتفع'; MSG.ar.an_dir_flat = 'ثابت';
  MSG.en.an_dir_down = 'dropped'; MSG.en.an_dir_up = 'rose'; MSG.en.an_dir_flat = 'unchanged';

  MSG.ar.an_metric_weight = 'الوزن'; MSG.en.an_metric_weight = 'Weight';
  MSG.ar.an_metric_fatMass = 'كتلة الدهون'; MSG.en.an_metric_fatMass = 'Fat mass';
  MSG.ar.an_metric_bf = 'نسبة الدهون'; MSG.en.an_metric_bf = 'Body fat %';
  MSG.ar.an_metric_lean = 'الكتلة الخالية من الدهون'; MSG.en.an_metric_lean = 'Lean (fat-free) mass';
  MSG.ar.an_metric_muscle = 'كتلة العضلات'; MSG.en.an_metric_muscle = 'Muscle mass';
  MSG.ar.an_metric_waterPct = 'مياه الجسم %'; MSG.en.an_metric_waterPct = 'Body water %';
  MSG.ar.an_metric_waterKg = 'مياه الجسم (كجم)'; MSG.en.an_metric_waterKg = 'Body water (kg)';
  MSG.ar.an_metric_bmi = 'BMI'; MSG.en.an_metric_bmi = 'BMI';
  MSG.ar.an_metric_bmr = 'BMR'; MSG.en.an_metric_bmr = 'BMR';
  MSG.ar.an_metric_visceral = 'الدهون الحشوية'; MSG.en.an_metric_visceral = 'Visceral fat';

  // register into settings.js dictionary (window.t)
  if (root.appSettings && typeof root.appSettings.extend === 'function') root.appSettings.extend(MSG);

  // Translate a structured message { k, v } with the given t() function.
  function text(m, tr) {
    if (!m) return '';
    var v = Object.assign({}, m.v || {});
    if (v.dir) v.dir = tr('an_dir_' + v.dir);
    return tr(m.k, v);
  }

  // "Rate of change" sentence, e.g. "-0.9 kg/week (...) — appropriate."
  function rateText(cmp, tr) {
    if (!cmp || !cmp.rateNote) return '';
    var out = tr(cmp.rateNote.k, cmp.rateNote.v) + tr('an_rc_' + cmp.rate.cat) + '.';
    var c = tr('an_rconf_' + cmp.rate.conf);
    return c && c !== 'an_rconf_' + cmp.rate.conf ? out + ' ' + c : out;
  }

  var api = {
    text: text,
    rateText: rateText,
    REF: REF,
    MSG: MSG,
    derive: derive,
    assess: assess,
    compare: compare,
    rateOf: rateOf,
    daysBetween: daysBetween
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.InbodyAnalysis = api;
})(typeof window !== 'undefined' ? window : globalThis);
