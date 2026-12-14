"use strict";

const payloadUrl = "./demo.bin";
const gate = document.getElementById("gate");
const statusText = document.getElementById("gate-status");
const viewer = document.getElementById("demo");
const keyPattern = /^[A-Za-z0-9_-]{43}$/;
const maxPayloadBytes = 12 * 1024 * 1024;
let controller = null;
let frameUrl = null;

function linkKey() {
    const keys = new URLSearchParams(location.hash.slice(1)).getAll("key");
    if (keys.length !== 1 || !keyPattern.test(keys[0])) throw new Error("Invalid demo link");
    const base64 = keys[0].replace(/-/g, "+").replace(/_/g, "/") + "=";
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    if (bytes.length !== 32) throw new Error("Invalid demo link");
    return bytes;
}

function clearFrame() {
    viewer.replaceChildren();
    if (frameUrl) {
        URL.revokeObjectURL(frameUrl);
        frameUrl = null;
    }
}

async function loadDemo() {
    controller?.abort();
    clearFrame();
    const operation = new AbortController();
    controller = operation;
    gate.hidden = false;
    delete gate.dataset.error;
    statusText.textContent = "デモを準備しています…";

    try {
        const keyBytes = linkKey();
        const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
        const response = await fetch(payloadUrl, {
            cache: "no-store",
            credentials: "omit",
            mode: "same-origin",
            redirect: "error",
            referrerPolicy: "no-referrer",
            signal: operation.signal,
        });
        const contentLength = Number(response.headers.get("Content-Length"));
        if (!response.ok || contentLength > maxPayloadBytes) throw new Error("Demo unavailable");
        const encrypted = new Uint8Array(await response.arrayBuffer());
        if (encrypted.length <= 28 || encrypted.length > maxPayloadBytes) throw new Error("Invalid demo payload");

        const iv = encrypted.subarray(0, 12);
        const ciphertext = encrypted.subarray(12);
        const compressed = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
        const plaintext = await new Response(stream).arrayBuffer();
        if (operation.signal.aborted) return;
        const html = new Blob([plaintext], { type: "text/html;charset=utf-8" });
        frameUrl = URL.createObjectURL(html);

        const frame = document.createElement("iframe");
        frame.title = "ONE EIGHT AI SALES デモ";
        frame.setAttribute("sandbox", "allow-same-origin allow-scripts allow-modals");
        frame.referrerPolicy = "no-referrer";
        frame.hidden = true;
        frame.addEventListener("load", () => {
            if (operation.signal.aborted) return;
            gate.hidden = true;
            frame.hidden = false;
        }, { once: true });
        frame.src = frameUrl;
        viewer.replaceChildren(frame);
    } catch {
        if (operation.signal.aborted) return;
        clearFrame();
        gate.dataset.error = "true";
        statusText.textContent = "デモを開けません。共有されたリンクをそのまま開いてください。";
    }
}

window.addEventListener("hashchange", loadDemo);
window.addEventListener("pagehide", () => {
    controller?.abort();
    clearFrame();
});
window.addEventListener("pageshow", event => {
    if (event.persisted) loadDemo();
});

loadDemo();
