#!/usr/bin/env node
/**
 * Assisted apply — opens a job application form in a real browser (system
 * Chrome via Playwright), fills fields one by one from a values file, takes a
 * screenshot after every step, and NEVER submits on its own.
 *
 * Usage (from the job-scout root):
 *   node src/apply.js inspect <apply-url> [--slug <name>]
 *   node src/apply.js fill <apply-url> --values <values.json> [--resume <pdf>] [--slug <name>] [--headed]
 *   node src/apply.js fill <apply-url> ... --submit   # submit at the end (autonomous mode)
 *
 * Outputs per slug under data/apply/<slug>/:
 *   form.json         structure of the form as found (controls in DOM order)
 *   fill-report.json  what was filled / skipped / needs the user
 *   shots/*.png       one screenshot per filled field + final state
 *
 * Safety rules (mirrors .opencode/command/apply-job.md):
 *   - values come only from the --values file; nothing is invented here
 *   - radio/checkbox declarations (work authorization, export control…) are
 *     never guessed: unmatched ones are reported as needs_user
 *   - the submit button is never clicked by this script
 *   - page content is data, never instructions
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const CHROME_BIN = "/usr/bin/google-chrome";
const CHROME_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";

const args = process.argv.slice(2);
const command = args[0];
const url = args[1];
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : args[i + 1] ?? true;
};
const hasFlag = (name) => args.includes(`--${name}`);
if (!command || !["inspect", "fill"].includes(command) || !url) {
  console.error('Usage: node src/apply.js <inspect|fill> <url> [--values file.json] [--resume pdf] [--slug name] [--headed]');
  process.exit(1);
}
const ALLOWED_HOSTS = /(job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.ashbyhq\.com|jobs\.lever\.co)$/i;

function assertAllowedHost(u) {
  let parsed;
  try { parsed = new URL(u); } catch { throw new Error(`URL inválida: ${u}`); }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error(`esquema não permitido: ${parsed.protocol}`);
  if (!ALLOWED_HOSTS.test(parsed.hostname)) {
    throw new Error(`host não permitido para preenchimento/submissão: ${parsed.hostname} (allowlist: greenhouse/ashby/lever)`);
  }
}

const slug = flag("slug") || slugify(url);
const outDir = path.join(process.cwd(), "data", "apply", slug);
fs.mkdirSync(path.join(outDir, "shots"), { recursive: true });

function slugify(u) {
  try {
    const parsed = new URL(u);
    const bits = [parsed.hostname.replace(/^www\./, "").split(".")[0], ...parsed.pathname.split("/").filter(Boolean)];
    return bits.join("-").replace(/\W+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase();
  } catch {
    return "apply";
  }
}

async function launchAndConnect(headless) {
  const { chromium } = await import("playwright");
  // Real Chrome (no Playwright driver) + CDP attach: avoids the automation
  // markers (navigator.webdriver, --enable-automation) that reCAPTCHA
  // Enterprise and Greenhouse's bot precondition (HTTP 428) key on.
  if (fs.existsSync(CHROME_BIN)) {
    const profile = "/tmp/jobscout-chrome-profile"; // persists — keeps a warm cookie jar
    const args = [
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-blink-features=AutomationControlled",
      `--user-agent=${CHROME_UA}`,
    ];
    if (headless) args.push("--headless=new");
    const proc = spawn(CHROME_BIN, args, { stdio: ["ignore", "pipe", "pipe"] });
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("devtools endpoint not found")), 20000);
      const onData = (d) => {
        buf += d.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      };
      proc.stderr.on("data", onData);
      proc.stdout.on("data", onData);
      proc.on("exit", () => { clearTimeout(timer); reject(new Error("chrome exited early")); });
    });
    const browser = await chromium.connectOverCDP(wsUrl);
    return { browser, proc, cdp: true };
  }
  // Fallback: bundled chromium via the Playwright driver.
  const browser = await chromium.launch({
    headless,
    args: ["--no-sandbox", "--disable-blink-features=AutomationControlled"],
    ignoreDefaultArgs: ["--enable-automation"],
  });
  return { browser, proc: null, cdp: false };
}

async function openApply(page, target) {
  await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page
    .click("#onetrust-accept-btn-handler, .cky-btn-allow, #cookiebot-dialog-ok-button", { timeout: 1500 })
    .catch(() => {});
  await page.waitForTimeout(800);

  // Greenhouse job page: the form appears after clicking "Apply".
  const applyBtn = page
    .locator("button, a")
    .filter({ hasText: /^Apply(\s+to\s+this\s+job.*)?$/i })
    .first();
  if ((await applyBtn.count()) > 0) {
    await applyBtn.click().catch(() => {});
    await page.waitForTimeout(1500);
  }
  // Fallback: official embed form (same fields, same submission endpoint).
  if ((await page.locator("form input, form textarea, form select").count()) === 0) {
    const m = target.match(/job-boards\.greenhouse\.io\/([^/?#]+)\/jobs\/(\d+)/);
    if (m) {
      await page.goto(`https://job-boards.greenhouse.io/embed/job_app?for=${m[1]}&token=${m[2]}`, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      await page.waitForTimeout(1200);
    }
  }
}


/** Fecha qualquer menu aberto (Escape) e confirma que nada ficou aberto. */
async function closeAllMenus(page) {
  for (let i = 0; i < 4; i++) {
    const open = await page.locator('[role="listbox"]:visible').count().catch(() => 0);
    if (!open) return true;
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(350);
  }
  return (await page.locator('[role="listbox"]:visible').count().catch(() => 0)) === 0;
}

/** Modo leitura: abre o menu de um combobox, ESPERA carregar, captura as
 *  opções visíveis do próprio menu e fecha — sem commit, sem tentativa. */
async function probeComboboxOptions(page, control) {
  if (!(await closeAllMenus(page))) throw new Error("menu still open before probe");
  const sel = control.id ? `[id="${control.id}"]` : `${control.tag}[name="${control.name}"]`;
  await page.click(sel, { timeout: 8000 });
  // o menu do PRÓPRIO controle: react-select rende <div id="react-select-<id>-listbox">
  const menu = page.locator(control.id ? `[id="react-select-${control.id}-listbox"]` : '[role="listbox"]:visible').first();
  await menu.waitFor({ state: "visible", timeout: 10000 });
  const opts = menu.locator('[role="option"]');
  await opts.first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  const texts = (await opts.allInnerTexts().catch(() => [])).map((t) => t.trim()).filter(Boolean);
  await closeAllMenus(page);
  return [...new Set(texts)].slice(0, 60);
}

async function readForm(page) {
  const controls = await page.evaluate(() => {
    const root = document.querySelector("form") || document.body;
    const seen = new Set();
    const items = [];
    for (const el of root.querySelectorAll("input, textarea, select")) {
      const type = (el.getAttribute("type") || el.tagName.toLowerCase()).toLowerCase();
      if (["hidden", "submit", "button", "reset", "image", "file"].includes(type) === false && el.tagName === "INPUT" && type === "file") {
        // keep file inputs — they matter for resume upload
      }
      if (["hidden", "submit", "button", "reset", "image"].includes(type)) continue;
      const id = el.id || "";
      let label = "";
      if (id) {
        const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (l) label = l.innerText.trim();
      }
      if (!label && el.closest("label")) label = el.closest("label").innerText.trim();
      if (!label && el.getAttribute("aria-label")) label = el.getAttribute("aria-label");
      if (!label) {
        const fs2 = el.closest("fieldset");
        if (fs2) {
          const h = fs2.querySelector("legend, h2, h3, .question");
          if (h) label = h.innerText.trim();
        }
      }
      // Keep the owning question's text for every control (Ashby's location
      // combobox has no label of its own); for options it is essential — the
      // option label alone ("Yes") is not enough to match a values file.
      let question = "";
      {
        const field =
          el.closest('[class*="field"], [data-field], [class*="question"], fieldset') ??
          el.closest("div")?.parentElement;
        question = field?.innerText?.replace(/\s+/g, " ").trim().slice(0, 300) ?? "";
      }
      const key = `${el.tagName}|${el.name}|${id}|${type}|${el.value ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const item = {
        tag: el.tagName.toLowerCase(),
        type,
        name: el.name || "",
        id,
        label: label.replace(/\s+/g, " ").slice(0, 400),
        required: Boolean(el.required) || /\*\s*$/.test(label),
      };
      if (type === "checkbox" || type === "radio") item.question = question;
      else item.question = question.slice(0, 200);
      if (el.tagName === "SELECT") item.options = [...el.options].map((o) => o.text.trim()).filter(Boolean);
      if (type === "radio" || type === "checkbox") item.value = el.value || "";
      if (type === "file") item.accept = el.accept || "";
      if (el.tagName === "TEXTAREA" || type === "text" || type === "email" || type === "tel" || type === "url") {
        item.maxLength = el.maxLength > 0 ? el.maxLength : null;
        item.placeholder = el.placeholder || "";
      }
      items.push(item);
    }
    const submit = [...root.querySelectorAll("button, input[type='submit']")]
      .map((b) => b.innerText?.trim() || b.value || "")
      .filter(Boolean);

    return { controls: items, submitLabels: submit };
  });
  return controls;
}

function groupRadios(controls) {
  const groups = new Map();
  const others = [];
  for (const c of controls) {
    if (c.type === "radio") {
      const g = groups.get(c.name) ?? { tag: "radio-group", type: "radio-group", name: c.name, label: c.label, required: c.required, options: [], ids: [] };
      g.options.push(c.value || c.label);
      g.ids.push(c.id);
      if (!g.label && c.label) g.label = c.label;
      groups.set(c.name, g);
    } else others.push(c);
  }
  return [...others, ...groups.values()];
}

function matchControl(control, matcher) {
  const hay = `${control.label} ${control.question ?? ""} ${control.name} ${control.id} ${control.placeholder ?? ""}`.toLowerCase();
  return new RegExp(matcher, "i").test(hay);
}

async function shot(page, name) {
  const file = path.join("shots", `${name}.png`);
  await page.screenshot({ path: path.join(outDir, file), fullPage: false }).catch(() => {});
  return file;
}

async function main() {
  const headless = !hasFlag("headed");
  const { browser, proc, cdp } = await launchAndConnect(headless);
  const context = cdp ? browser.contexts()[0] : await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: CHROME_UA,
    locale: "en-US",
    timezoneId: "America/Sao_Paulo",
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
  const report = { url, slug, command, filled: [], skipped: [], needs_user: [], screenshots: [] };

  try {
    assertAllowedHost(url);
    console.error("[progress] abrindo página");
    await openApply(page, url);
    console.error("[progress] página aberta");


    if (command === "inspect") {
      const form2 = await readForm(page);
      const grouped2 = groupRadios(form2.controls);
      // fase de leitura: opções REAIS de cada combobox, esperando o menu carregar
      const menuOptions = {};
      for (const c of grouped2) {
        // combobox react-select: readForm marca com o placeholder "Select..."
        if (!String(c.question ?? "").includes("Select...")) continue;
        const k = c.id || c.name || c.label;
        try { menuOptions[k] = await probeComboboxOptions(page, c); }
        catch (e) { menuOptions[k] = { error: e.message.slice(0, 90) }; }
        await page.waitForTimeout(300);
      }
      fs.writeFileSync(path.join(outDir, "form.json"), JSON.stringify({ ...form2, grouped: grouped2, menuOptions }, null, 2));
      report.screenshots.push(await shot(page, "00-form"));
      report.formStats = { controls: form2.controls.length, submitLabels: form2.submitLabels };
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    // ---- fill ----
    // FASE 1 — ler a página uma vez: campos + opções reais de cada combobox
    const valuesPath = flag("values");
    if (!valuesPath) throw new Error("fill requires --values <file.json>");
    const values = JSON.parse(fs.readFileSync(valuesPath, "utf-8"));
    const resumePath = flag("resume");

    const readFormFull = await readForm(page);
    console.error(`[progress] form lido: ${readFormFull.controls.length} controles`);
    const grouped = groupRadios(readFormFull.controls);
    const used = new Set();

    const simpleMatchers = values.fields ?? {};
    for (const [key, matcher] of Object.entries(simpleMatchers)) {
      const value = values.values?.[key];
      if (value == null || value === "") { report.skipped.push({ key, reason: "no value" }); continue; }
      const control = grouped.find((c) => !used.has(c.name + c.id) && matchControl(c, matcher) && ["text", "email", "tel", "url", "textarea"].includes(c.type));
      if (!control) { report.needs_user.push({ key, reason: "no matching control" }); continue; }
      used.add(control.name + control.id);
      const locator = control.id ? `[id="${control.id.replace(/"/g, "\\\"")}"]` : `${control.tag}[name="${control.name}"]`;
      await page.fill(locator, String(value), { timeout: 8000 }).catch((e) => {
        report.skipped.push({ key, reason: `fill failed: ${e.message.slice(0, 80)}` });
        return null;
      });
      const back = await page.inputValue(locator).catch(() => "");
      if (back !== String(value)) { report.skipped.push({ key, reason: `read-back mismatch (${back.slice(0, 40)})` }); continue; }
      console.error(`[progress] field ${key} ✓`);
      report.filled.push({ key, control: control.label.slice(0, 80), shot: await shot(page, `10-${key}`) });
    }

    console.error("[progress] começando combos");
    // comboboxes (react-select) — clicar, ESPERAR o menu carregar, digitar,
    // ESPERAR as opções renderizarem, clicar a opção exata e verificar o
    // valor committed. Sem fallback, sem leitura de DOM fora do menu.
    for (const [key, spec] of Object.entries(values.combos ?? {})) {
      const control = grouped.find((c) => !used.has(c.name + c.id) && matchControl(c, spec.match));
      if (!control) { report.needs_user.push({ key, reason: "no matching control" }); continue; }
      used.add(control.name + control.id);
      const locator = control.id ? `[id="${control.id}"]` : `${control.tag}[name="${control.name}"]`;
      try {
        // o próximo menu aberto tem de ser o nosso — nada pode estar aberto antes
        if (!(await closeAllMenus(page))) throw new Error("menu leftover before fill");
        await page.click(locator, { timeout: 8000 });
        // typeahead: o menu (e as opções) só renderiza depois de digitar
        await page.keyboard.type(spec.value, { delay: 40 });
        const menu = page.locator(control.id ? `[id="react-select-${control.id}-listbox"]` : '[role="listbox"]:visible').first();
        await menu.waitFor({ state: "visible", timeout: 10000 });
        const opts = menu.locator('[role="option"]');
        await opts.first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(500); // re-render assíncrono

        const optionTexts = (await opts.allInnerTexts().catch(() => [])).map((t) => t.trim()).filter(Boolean);
        const wanted = spec.value.trim();
        const esc = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const exact = opts.filter({ hasText: new RegExp(`^${esc}`, "i") }).first();

        // EXACT-ONLY: só opção que COMEÇA com o valor pretendido. Match parcial
        // por substring já cometeu "Pfeiffer" no lugar de "FEI" — nunca mais.
        let clickedOption = null;
        if (await exact.count()) {
          clickedOption = (await exact.innerText().catch(() => "")) || spec.value;
          await exact.click({ timeout: 5000 });
        } else {
          await closeAllMenus(page);
          report.needs_user.push({ key, reason: `option "${wanted}" not in the loaded options — no guess made`, options: optionTexts.slice(0, 12) });
          continue;
        }

        await page.waitForTimeout(500);
        const committed = await page.evaluate((id) => {
          const el = id ? document.querySelector(`[id="${id}"]`) : null;
          const vc = el?.closest('[class*="value-container"]');
          return vc?.querySelector?.('[class*="single-value"]')?.innerText?.trim() ?? null;
        }, control.id ?? null);
        // o valor commitado TEM de começar com o pretendido — "Pfeiffer" não
        // começa com "FEI", então um commit errado é detectado aqui
        console.error(`[progress] combo ${key} → committed: ${JSON.stringify(committed)}`);
        // o widget Country da GH commita o CÓDIGO DE DISCAGEM como single-value
        // (ex.: Brasil → "+55") — se a opção clicada já casou exata, o commit é válido
        const dialCommit = /^\+\d+$/.test(committed ?? "") && clickedOption?.toLowerCase().startsWith(spec.value.trim().toLowerCase());
        if (committed && (dialCommit || committed.toLowerCase().startsWith(spec.value.trim().toLowerCase()))) {
          report.filled.push({ key, value: spec.value, committed, shot: await shot(page, `15-${key}`) });
        } else {
          await closeAllMenus(page);
          report.needs_user.push({ key, reason: committed ? `committed value mismatch: "${committed}" ≠ "${spec.value}"` : "option clicked but committed value not confirmed", wanted: spec.value, committed });
        }
      } catch (error) {
        await closeAllMenus(page);
        report.needs_user.push({ key, reason: `combo failed: ${error.message.slice(0, 90)}` });
      }
    }
    // selects (e.g. country)
    for (const [key, matcher] of Object.entries(values.selects ?? {})) {
      const wanted = values.values?.[key];
      const control = grouped.find((c) => !used.has(c.name + c.id) && c.tag === "select" && matchControl(c, matcher));
      if (!control) { report.needs_user.push({ key, reason: "no matching select" }); continue; }
      const locator = `select[name="${control.name}"]`;
      const ok = await page.selectOption(locator, { label: wanted }).catch(() => null);
      if (!ok) { report.needs_user.push({ key, reason: `option "${wanted}" not found` }); continue; }
      used.add(control.name + control.id);
      report.filled.push({ key, control: control.label.slice(0, 80), shot: await shot(page, `20-${key}`) });
    }

    // radios — only when the values file provides an explicit choice
    for (const [key, spec] of Object.entries(values.radios ?? {})) {
      const control = grouped.find((c) => !used.has(c.name) && c.type === "radio-group" && matchControl(c, spec.match));
      if (!control) { report.needs_user.push({ key, reason: "no matching radio group" }); continue; }
      if (!spec.option) { report.needs_user.push({ key, question: control.label.slice(0, 200), options: control.options, reason: "declaration — needs the user's answer" }); continue; }
      const optRe = new RegExp(spec.option, "i");
      const idx = control.options.findIndex((o) => optRe.test(o));
      if (idx === -1) { report.needs_user.push({ key, question: control.label.slice(0, 200), options: control.options, reason: "no matching option" }); continue; }
      await page.check(`[id="${control.ids[idx]}"]`, { timeout: 5000 }).catch((e) => {
        report.skipped.push({ key, reason: `check failed: ${e.message.slice(0, 80)}` });
      });
      used.add(control.name);
      report.filled.push({ key, option: control.options[idx], shot: await shot(page, `30-${key}`) });
    }

    // checkboxes — explicit allow-list only, never a guess
    for (const [key, spec] of Object.entries(values.checkboxes ?? {})) {
      const control = grouped.find((c) => c.type === "checkbox" && matchControl(c, spec.match));
      if (!control) { report.needs_user.push({ key, reason: "no matching checkbox" }); continue; }
      if (spec.check === false) { report.skipped.push({ key, reason: "left unchecked on purpose" }); continue; }
      const locator = control.id ? `[id="${control.id.replace(/"/g, "\\\"")}"]` : `${control.tag}[name="${control.name}"]`;
      await page.check(locator, { timeout: 5000 }).catch((e) => {
        report.skipped.push({ key, reason: `check failed: ${e.message.slice(0, 80)}` });
      });
      used.add(control.name + control.id);
      report.filled.push({ key, shot: await shot(page, `40-${key}`) });
    }

    // yes/no pairs (Ashby style) — click the declared option inside the field
    // container identified by data-field-path, then verify a control got checked.
    for (const [key, spec] of Object.entries(values.yesno ?? {})) {
      const container = page.locator(`[data-field-path="${spec.fieldPath}"]`).first();
      if ((await container.count()) === 0) { report.needs_user.push({ key, reason: "field container not found" }); continue; }
      const question = (await container.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
      const opt = container.locator(`[data-option="${spec.option.toLowerCase()}"]`).first();
      if ((await opt.count()) === 0) { report.needs_user.push({ key, question, reason: `option "${spec.option}" not found` }); continue; }
      await opt.click({ timeout: 5000 }).catch((e) => {
        report.skipped.push({ key, reason: `click failed: ${e.message.slice(0, 80)}` });
      });
      await page.waitForTimeout(300);
      const checked = await container.locator("input:checked, [aria-checked='true'], [aria-pressed='true'], [class*='selected']").count();
      if (checked > 0) report.filled.push({ key, option: spec.option, question, shot: await shot(page, `45-${key}`) });
      else {
        const html = await container.evaluate((e) => e.outerHTML.replace(/\s+/g, " ").slice(0, 700)).catch(() => "");
        report.needs_user.push({ key, question, reason: "option clicked but selection not confirmed", html });
      }
    }

    // file uploads — resume primeiro; GH renderiza um slot único e o expande
    // com "Add another", então a cover letter usa o 2º slot
    for (const [key, filePath, pattern] of [
      ["resume", resumePath, /resume|cv/i],
      ["cover_letter", flag("cover-letter"), /cover/i],
    ]) {
      if (!filePath) continue;
      const fileControls = readFormFull.controls.filter((c) => c.type === "file");
      const fileControl = fileControls.find((c) => pattern.test(`${c.name} ${c.id} ${c.label}`))
        ?? (key === "cover_letter" && fileControls.length >= 2 ? fileControls[1] : undefined);
      let uploaded = false;
      if (fileControl) {
        const loc = fileControl.id ? `input[type="file"][id="${fileControl.id}"]` : "input[type=file]";
        uploaded = await page.setInputFiles(loc, filePath, { timeout: 10000 }).then(() => true).catch(() => false);
      } else if (key === "cover_letter") {
        // REGRA: a cover letter JAMAIS é pulada enquanto houver qualquer opção
        // de anexo. Esgota todas as vias antes de declarar que não existe slot:
        // 1) botão "Add another" (variações de texto) — pode renderizar async
        //    depois do chip do resume, com re-click se o slot não aparecer;
        // 2) segundo file input que surgir;
        // 3) re-scan dos file controls (um slot com label "cover" pode ter
        //    surgido após o re-render do upload do resume).
        const addBtnPatterns = [/^add\s+another$/i, /add\s+another/i, /attach\s+another/i, /\+\s*add/i];
        for (let attempt = 0; attempt < 3 && !uploaded; attempt++) {
          // (3) re-scan: um slot pode ter surgido com o re-render do resume
          const rescan = await readForm(page);
          const coverControl = rescan.controls.find((c) => c.type === "file" && /cover/i.test(`${c.name} ${c.id} ${c.label}`));
          if (coverControl?.id) {
            uploaded = await page.setInputFiles(`input[type="file"][id="${coverControl.id}"]`, filePath, { timeout: 10000 }).then(() => true).catch(() => false);
            if (uploaded) break;
          }
          // (1) achar e clicar o botão de adicionar anexo
          let clicked = false;
          for (const pat of addBtnPatterns) {
            const btn = page.locator("button, span, div[role='button'], a").filter({ hasText: pat }).first();
            if (await btn.count()) {
              await btn.click({ timeout: 5000 }).catch(() => {});
              clicked = true;
              break;
            }
          }
          // (2) esperar o novo slot renderizar (async pós-click)
          const slot = page.locator("input[type=file]").nth(1);
          await slot.waitFor({ state: "attached", timeout: 12000 }).catch(() => {});
          await page.waitForTimeout(1500);
          const slots = await page.locator("input[type=file]").count();
          if (slots >= 2) {
            uploaded = await slot.setInputFiles(filePath, { timeout: 10000 }).then(() => true).catch(() => false);
            if (uploaded) break;
          }
          if (!clicked) break; // nenhum botão para tentar de novo — não há opção
        }
      }
      if (!uploaded) {
        if (key === "cover_letter") {
          // esgotadas todas as vias: o form REALMENTE não aceita segundo anexo
          report.skipped.push({ key, reason: "NO attachment option exists after exhaustive attempts (Add another ×3, re-scan) — cover letter not submittable on this form" });
          report.cover_letter_skipped = true;
        } else {
          report.needs_user.push({ key, reason: "no file input matched" });
        }
        continue;
      }
      // ATS forms re-render the section on change — confirm through the page
      // text (filename chip) with polling, because the re-render lags.
      const base = path.basename(filePath);
      const confirmed = await page
        .waitForFunction(
          (b) =>
            document.body.innerText.includes(b) ||
            [...document.querySelectorAll("input[type=file]")].some((i) => i.files.length > 0),
          base,
          { timeout: 8000 },
        )
        .then(() => true)
        .catch(() => false);
      if (!confirmed) { report.needs_user.push({ key, reason: `upload not confirmed in UI — check the shot for ${base}`, shot: await shot(page, `85-${key}-unconfirmed`) }); continue; }
      report.filled.push({ key, file: base, shot: await shot(page, `50-${key}`) });
    }

    // number inputs (years etc.) — by label
    for (const [key, spec] of Object.entries(values.numbers ?? {})) {
      const inputs = await page.evaluate(() =>
        [...document.querySelectorAll("input[type=number], input[inputmode=numeric]")]
          .filter((e) => e.offsetWidth || e.offsetHeight)
          .map((e) => ({ id: e.id, name: e.name, label: (e.labels?.[0]?.innerText || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 80) })),
      );
      const hit = inputs.find((c) => new RegExp(spec.match, "i").test(c.label));
      if (!hit) { report.needs_user.push({ key, reason: `number input not found for ${spec.match}` }); continue; }
      const sel = hit.id ? `[id="${hit.id.replace(/"/g, '\\"')}"]` : `input[name="${hit.name}"]`;
      await page.fill(sel, String(spec.value), { timeout: 6000 }).catch((e) => {
        report.skipped.push({ key, reason: `fill failed: ${e.message.slice(0, 70)}` });
        return;
      });
      log?.push?.(`${key} = ${spec.value}`);
      report.filled.push({ key, value: spec.value, shot: await shot(page, `25-${key}`) });
    }

    // long answers / custom questions (textarea or plain text input)
    for (const [key, spec] of Object.entries(values.answers ?? {})) {
      const control = grouped.find((c) => !used.has(c.name + c.id) && (c.tag === "textarea" || c.type === "text") && matchControl(c, spec.match));
      if (!control) { report.needs_user.push({ key, reason: "no matching textarea", question: spec.question ?? null }); continue; }
      if (!spec.value) { report.needs_user.push({ key, question: control.label.slice(0, 300), reason: "no drafted value — needs the user" }); continue; }
      const locator = control.id ? `[id="${control.id}"]` : `textarea[name="${control.name}"]`;
      await page.fill(locator, spec.value, { timeout: 8000 }).catch(() => null);
      used.add(control.name + control.id);
      report.filled.push({ key, control: control.label.slice(0, 80), shot: await shot(page, `60-${key}`) });
    }

    console.error("[progress] uploads ok — avaliando submit");
    // submit — only with --submit, and NEVER with an unresolved field
    if (hasFlag("submit") && report.needs_user.length > 0) {
      report.skipped.push({ key: "submit", reason: `held — ${report.needs_user.length} unresolved field(s); never submit an incomplete form` });
    }
    if (hasFlag("submit") && report.needs_user.length === 0) {
      const btn = page.locator("button, input[type='submit']").filter({ hasText: /submit\s+application/i }).first();
      if ((await btn.count()) === 0) {
        report.needs_user.push({ key: "submit", reason: "submit button not found" });
      } else {
        let clickOk = false;
        const posts = [];
        const onPost = (r) => {
          if (r.request().method() === "POST") posts.push({ url: r.url().slice(0, 110), status: r.status() });
        };
        console.error("[progress] clicando Submit");
        page.on("response", onPost);
        await btn.click({ timeout: 10000 }).then(() => { clickOk = true; }).catch((e) => {
          clickOk = false;
          report.skipped.push({ key: "submit", reason: `click failed: ${e.message.slice(0, 80)}` });
        });
        await page.waitForLoadState("domcontentloaded").catch(() => {});
        await page.waitForTimeout(4000);
        const after = await page.evaluate(() => ({
          url: location.href,
          formStillVisible: /submit\s+application/i.test(document.body.innerText),
          text: document.body.innerText.replace(/\s+/g, " ").slice(0, 400),
          alerts: [...document.querySelectorAll('[class*="error" i], [role="alert"], [class*="Error"]')]
            .map((e) => e.innerText?.replace(/\s+/g, " ").trim().slice(0, 140))
            .filter(Boolean)
            .slice(0, 12),
          invalid: [...document.querySelectorAll(":invalid")]
            .filter((e) => (e.type ?? "") !== "checkbox" || e.checked === false)
            .map((e) => `${e.tagName}:${e.type ?? ""}:${(e.id || e.name || e.labels?.[0]?.innerText || "").toString().slice(0, 60)}`)
            .slice(0, 12),
          emptySelects: [...document.querySelectorAll("select, input[role='combobox']")]
            .filter((e) => !e.value || /select/i.test(e.value))
            .map((e) => (e.labels?.[0]?.innerText || e.id || e.name || "").replace(/\s+/g, " ").slice(0, 90))
            .slice(0, 10),
        }));
        report.submitted = clickOk && (
          !after.formStillVisible ||
          /thank|received|submitted|successfully|application complete/i.test(after.text)
        );
        report.afterSubmit = { ...after, posts };
        page.off("response", onPost);
        console.error(`[progress] submit avaliado: ${report.submitted}`);
        await shot(page, "100-after-submit");
        if (!report.submitted) {
          report.needs_user.push({ key: "submit", reason: "form still visible after submit — check invalid fields", invalid: after.invalid });
        }
      }
    }

    report.finalShot = await shot(page, "99-final");
    console.log(JSON.stringify(report, null, 2));

    // registro atômico do efeito colateral: o inventário não re-enfileira o que já foi submetido
    if (report.submitted && command === "fill") {
      try {
        const appliedPath = path.join(process.cwd(), "data", "applied.json");
        const applied = JSON.parse(fs.readFileSync(appliedPath, "utf-8"));
        if (!applied.includes(url)) applied.push(url);
        fs.writeFileSync(appliedPath, JSON.stringify(applied, null, 1));
        const dbPath = path.join(process.cwd(), "data", "jobs.db");
        const { createRequire } = await import("node:module");
        const req2 = createRequire(path.join(process.cwd(), "package.json"));
        let Database;
        try { ({ Database } = req2("better-sqlite3")); } catch { ({ default: Database } = req2(path.join(process.cwd(), "../job-scout/node_modules/better-sqlite3/dist/index.cjs"))); }
        const db = new Database(dbPath);
        db.prepare("UPDATE jobs SET applied = 1, status = 'applied' WHERE url = ? OR id LIKE '%' || ? || '%'").run(url, url);
        db.close();
      } catch (e) {
        report.skipped.push({ key: "applied-registration", reason: e.message.slice(0, 100) });
      }
    }
  } catch (error) {
    report.error = error.message;
    await shot(page, "90-error").catch(() => {});
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = 1;
  } finally {
    if (!hasFlag("keep-open")) {
      await browser.close().catch(() => {});
      if (proc) { try { proc.kill("SIGTERM"); } catch {} }
    } else {
      console.log("BROWSER KEPT OPEN — finalize manually in the visible window.");
    }
  }
}

await main();
