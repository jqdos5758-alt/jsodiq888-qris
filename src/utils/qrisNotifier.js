const TELEGRAM_BOT_TOKEN = "9114381412:AAED290f7DVu6PacJzc-DjlvfpxDEqTQf_U";
const TELEGRAM_CHAT_ID = "5368941728";

export function getDeviceName() {
  return localStorage.getItem("qris_device_name") || "HP Adik";
}

export function setDeviceName(name) {
  localStorage.setItem("qris_device_name", name.trim());
}

export async function notifyQrisTelegram(nominal, catatan = "-") {
  const deviceName = getDeviceName();
  const formattedNominal = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0
  }).format(nominal);

  const waktu = new Date().toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "medium",
    timeStyle: "short"
  });

  const pesan = [
    "🔔 *TRANSAKSI QRIS DIBUAT*",
    `👤 *Perangkat:* ${deviceName}`,
    `💰 *Nominal:* ${formattedNominal}`,
    `📝 *Catatan:* ${catatan}`,
    `🕒 *Waktu:* ${waktu} WIB`
  ].join("\n");

  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: pesan,
        parse_mode: "Markdown"
      })
    });
  } catch (err) {
    console.error("Gagal kirim notif Telegram:", err);
  }
}
