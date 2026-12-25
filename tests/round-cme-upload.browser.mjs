import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";

const { chromium } = createRequire(import.meta.url)("playwright");
const origin = process.env.RC_TEST_ORIGIN || "http://127.0.0.1:5181";
const browser = await chromium.launch(process.env.RC04_CHROME ? {
  executablePath: process.env.RC04_CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"],
} : {});

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const id = "a0000000-0000-4000-8000-000000000001";
  const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const session = { id, meeting_date: day, starts_at: day + "T09:00:00+07:00", ends_at: day + "T12:00:00+07:00" };
  const ccme = "https://score.ccme.or.th/event/";
  const resident = { session_id: id, storage_path: `admin/${id}/resident.png`, attendee_url: ccme + "resident-fixture/audience/join" };
  const speakerUrl = ccme + "speaker-fixture/speaker/join";
  const specialUrl = ccme + "staff-fixture/audience/join";
  const oldPath = `admin/${id}/speaker/old.png`;
  let speaker = { storage_path: oldPath, speaker_url: speakerUrl };
  const uploaded = [], removed = [], written = [];
  let attendeeWrites = 0;

  async function qrFile(url) {
    await page.setContent(renderToStaticMarkup(createElement(QRCodeSVG, { value: url, size: 300, marginSize: 4 })));
    return { name: "image.png", mimeType: "image/png", buffer: await page.locator("svg").screenshot() };
  }
  const specialFile = await qrFile(specialUrl);
  const speakerFile = await qrFile(speakerUrl);
  const residentFile = await qrFile(resident.attendee_url);

  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.hostname !== "fixture.supabase.co") return route.abort();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204 });
    const name = url.pathname.split("/").at(-1);
    const bucket = "/resident-round-cme-qr/";
    const path = url.pathname.split(bucket)[1];
    if (url.pathname.startsWith("/storage/v1/object/sign/")) {
      if (req.method() === "GET") {
        const file = path === resident.storage_path ? residentFile : path.includes("/speaker/attendee/") ? specialFile : speakerFile;
        return route.fulfill({ contentType: file.mimeType, body: file.buffer });
      }
      return route.fulfill({ json: { signedURL: "/object/sign" + bucket + path + "?token=fixture" } });
    }
    if (url.pathname.startsWith("/storage/v1/object/")) {
      if (req.method() === "DELETE") removed.push(...req.postDataJSON().prefixes);
      else if (req.method() === "POST") uploaded.push(path);
      return route.fulfill({ json: {} });
    }
    let result = [];
    if (name === "admin_round_test_ids") result = { testIds: ["fixture-test"] };
    if (name === "resident_round_sessions") result = [session];
    if (name === "resident_round_cme_qr") result = [resident];
    if (name === "admin_get_round_cme_speaker_qr") result = [speaker];
    if (name === "admin_set_round_cme_speaker_qr") {
      const args = req.postDataJSON();
      written.push(args);
      result = speaker.storage_path;
      speaker = { storage_path: args.p_storage_path, speaker_url: args.p_speaker_url };
    }
    if (name === "set_resident_round_cme_attendee_qr") attendeeWrites++;
    if (name === "get_my_resident_round_cme_url") result = speaker.speaker_url;
    return route.fulfill({ json: result });
  });

  const speakerPanel = page.getByRole("region", { name: "QR สำหรับผู้บรรยาย" });
  const attendeePanel = page.getByRole("region", { name: "QR สำหรับผู้เข้าร่วม" });
  const specialLabel = "อัปโหลดภาพ (กรณีพิเศษ)";
  const normalUpload = speakerPanel.getByLabel("เปลี่ยนภาพ QR สำหรับผู้บรรยาย", { exact: true });
  const specialUpload = speakerPanel.getByLabel(specialLabel, { exact: true });
  const openPanel = () => page.getByRole("button", { name: "QR CME", exact: true }).click();
  await page.goto(origin + "/tests/round-workflow-browser.html");
  await openPanel();
  await normalUpload.waitFor();
  assert.equal(await attendeePanel.getByLabel(specialLabel, { exact: true }).count(), 0);
  await normalUpload.setInputFiles(specialFile);
  await page.getByText("กรุณาเลือกภาพ QR จาก CCME สำหรับผู้บรรยาย", { exact: true }).waitFor();
  await specialUpload.setInputFiles(speakerFile);
  await page.getByText("ภาพนี้เป็น QR สำหรับผู้บรรยาย", { exact: true }).waitFor();
  assert.equal(uploaded.length, 0);
  assert.equal(written.length, 0);

  await specialUpload.setInputFiles(specialFile);
  const specialLink = speakerPanel.getByRole("link", { name: "เปิดลิงก์ CCME ผู้เข้าร่วม (กรณีพิเศษ)" });
  await specialLink.waitFor();
  const specialPath = speaker.storage_path;
  assert.ok(specialPath.startsWith(`admin/${id}/speaker/attendee/`));
  assert.deepEqual(written, [{ p_session_id: id, p_storage_path: specialPath, p_speaker_url: specialUrl }]);
  assert.deepEqual(removed, [oldPath]);
  await page.reload();
  await openPanel();
  await specialLink.waitFor();
  assert.equal(await specialLink.getAttribute("href"), specialUrl);
  assert.equal(await attendeePanel.getByRole("link").getAttribute("href"), resident.attendee_url);
  const staffLink = await page.evaluate(async sessionId => {
    const { loadMyRoundCmeUrl } = await import("/src/residentApi.js");
    return loadMyRoundCmeUrl(sessionId, "staff");
  }, id);
  assert.equal(staffLink, specialUrl);

  await normalUpload.setInputFiles(speakerFile);
  const normalLink = speakerPanel.getByRole("link", { name: "เปิดลิงก์ CCME สำหรับผู้บรรยาย" });
  await normalLink.waitFor();
  assert.equal(await normalLink.getAttribute("href"), speakerUrl);
  assert.equal(speaker.storage_path.split("/").slice(0, -1).join("/"), `admin/${id}/speaker`);
  assert.deepEqual(uploaded, [specialPath, speaker.storage_path]);
  assert.deepEqual(removed, [oldPath, specialPath]);
  assert.equal(attendeeWrites, 0);
  console.log("PASS special and normal speaker uploads decode PNGs, replace the speaker image and preserve the Resident QR");
} finally {
  await browser.close();
}
