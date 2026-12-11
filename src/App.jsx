import { notifyQrisTelegram, getDeviceName, setDeviceName } from "./utils/qrisNotifier";
import { useState, useEffect } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';

function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? (crc << 1) ^ 0x1021 : crc << 1;
    }
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

function parseTlv(qris) {
  const tags = [];
  let i = 0;
  while (i + 4 <= qris.length) {
    const tag = qris.slice(i, i + 2);
    const len = parseInt(qris.slice(i + 2, i + 4), 10);
    if (Number.isNaN(len) || i + 4 + len > qris.length) break;
    const val = qris.slice(i + 4, i + 4 + len);
    tags.push({ tag, val });
    i += 4 + len;
  }
  return tags;
}

function buildDynamicQris(rawQr, amount) {
  const s = rawQr.trim();
  if (!s.startsWith('000201') || s.length < 20) {
    throw new Error('Format QRIS tidak valid (harus diawali 000201).');
  }

  const tags = parseTlv(s);
  if (tags.length === 0) {
    throw new Error('Gagal membaca struktur tag TLV pada QRIS.');
  }

  const amtStr = String(Math.floor(Number(amount)));
  const filtered = [];
  let hasCountry = false;

  for (const item of tags) {
    if (item.tag === '63' || item.tag === '54') continue;
    if (item.tag === '01') {
      filtered.push({ tag: '01', val: '12' });
      continue;
    }
    if (item.tag === '58') {
      hasCountry = true;
      filtered.push({ tag: '54', val: amtStr });
    }
    filtered.push(item);
  }

  if (!hasCountry) {
    throw new Error('Tag kode negara (58) tidak ditemukan pada QRIS.');
  }

  const body = filtered
    .map((t) => t.tag + String(t.val.length).padStart(2, '0') + t.val)
    .join('');

  const payload = body + '6304';
  return payload + crc16(payload);
}

export default function App() {
  const [staticQr, setStaticQr] = useState(() => localStorage.getItem('jsodiq888_static_qr') || '');
  const [amount, setAmount] = useState('');
  const [deviceName, updateDeviceName] = useState(() => getDeviceName());
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [displayNominal, setDisplayNominal] = useState('');
  const [scanStatus, setScanStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    localStorage.setItem('jsodiq888_static_qr', staticQr);
  }, [staticQr]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setScanStatus('Membaca kode QRIS...');

    try {
      const bmp = await createImageBitmap(file);
      if ('BarcodeDetector' in window) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(bmp);
        if (codes.length > 0) {
          setStaticQr(codes[0].rawValue.trim());
          setScanStatus('✓ QRIS berhasil dibaca & disimpan!');
          return;
        }
      }

      const scale = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);

      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height);
      if (code && code.data) {
        setStaticQr(code.data.trim());
        setScanStatus('✓ QRIS berhasil dibaca & disimpan!');
        return;
      }
      throw new Error('QR tidak terbaca. Potong (crop) gambar lebih dekat ke kotak QRIS.');
    } catch (err) {
      setScanStatus('');
      setErrorMsg(err.message);
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!staticQr.trim()) {
      setErrorMsg('Kotak string QRIS masih kosong.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setErrorMsg('Masukkan nominal transaksi yang valid.');
      return;
    }

    try {
      const dynamicString = buildDynamicQris(staticQr, amount);
      const url = await QRCode.toDataURL(dynamicString, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' }
      });
      setQrDataUrl(url);
      setDisplayNominal('Rp ' + Number(amount).toLocaleString('id-ID'));
      await notifyQrisTelegram(amount);
    } catch (err) {
      setQrDataUrl('');
      setErrorMsg(err.message);
    }
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QRIS_jsodiq888_${amount}.png`;
    link.click();
  };

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <h2 style={styles.title}>&gt;_ jsodiq888</h2>
        <div style={styles.sub}>DYNAMIC QRIS GENERATOR // REACT PWA</div>

        <label style={styles.label}>1. PILIH GAMBAR QRIS (STATIS / DINAMIS)</label>
        <label htmlFor="qrFile" style={styles.fileBtn}>
          📷 SCAN / PILIH FOTO QRIS
        </label>
        <input
          id="qrFile"
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          style={{ display: 'none' }}
        />
        {scanStatus && <div style={styles.ok}>{scanStatus}</div>}

        <form onSubmit={handleGenerate}>
          <label style={styles.label}>2. STRING QRIS (OTOMATIS / MANUAL)</label>
          <textarea
            rows={3}
            value={staticQr}
            onChange={(e) => setStaticQr(e.target.value)}
            placeholder="Otomatis terisi saat pilih foto QRIS, atau tempel teks 000201..."
            style={styles.textarea}
          />

          <label style={styles.label}>0. NAMA PERANGKAT (HP KASIR)</label>
          <input
            type="text"
            value={deviceName}
            onChange={(e) => {
              updateDeviceName(e.target.value);
              setDeviceName(e.target.value);
            }}
            placeholder="Contoh: HP Adik"
            style={styles.input}
          />

          <label style={styles.label}>3. NOMINAL TRANSAKSI (Rp)</label>
          <input
            type="number"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Contoh: 100000"
            style={styles.input}
          />

          <button type="submit" style={styles.btnPrimary}>
            GENERATE QRIS DINAMIS
          </button>
        </form>

        {errorMsg && <div style={styles.err}>{errorMsg}</div>}

        {qrDataUrl && (
          <div style={styles.resultBox}>
            <div style={styles.nominal}>{displayNominal}</div>
            <img src={qrDataUrl} alt="QRIS Dinamis" style={styles.qrImg} />
            <button type="button" onClick={handleDownload} style={styles.btnSuccess}>
              SIMPAN GAMBAR PNG
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: '#1e1e1e',
    color: '#d4d4d4',
    fontFamily: "'Courier New', monospace",
    padding: '16px',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start'
  },
  card: {
    width: '100%',
    maxWidth: '440px',
    background: '#252526',
    border: '1px solid #3c3c3c',
    borderRadius: '8px',
    padding: '20px'
  },
  title: { margin: '0 0 4px', color: '#4ec9b0', fontSize: '18px' },
  sub: { color: '#858585', fontSize: '12px', marginBottom: '18px' },
  label: { display: 'block', fontSize: '12px', color: '#9cdcfe', marginBottom: '6px' },
  fileBtn: {
    display: 'block',
    width: '100%',
    textAlign: 'center',
    background: '#383838',
    border: '1px dashed #4ec9b0',
    color: '#4ec9b0',
    borderRadius: '4px',
    padding: '12px',
    fontSize: '13px',
    fontWeight: 'bold',
    cursor: 'pointer',
    marginBottom: '12px',
    boxSizing: 'border-box'
  },
  textarea: {
    width: '100%',
    background: '#1e1e1e',
    color: '#ce9178',
    border: '1px solid #3c3c3c',
    borderRadius: '4px',
    padding: '10px',
    fontSize: '13px',
    marginBottom: '12px',
    boxSizing: 'border-box',
    fontFamily: "'Courier New', monospace"
  },
  input: {
    width: '100%',
    background: '#1e1e1e',
    color: '#b5cea8',
    border: '1px solid #3c3c3c',
    borderRadius: '4px',
    padding: '10px',
    fontSize: '18px',
    fontWeight: 'bold',
    marginBottom: '14px',
    boxSizing: 'border-box',
    fontFamily: "'Courier New', monospace"
  },
  btnPrimary: {
    display: 'block',
    width: '100%',
    background: '#0e639c',
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    padding: '12px',
    fontSize: '14px',
    fontWeight: 'bold',
    cursor: 'pointer',
    fontFamily: "'Courier New', monospace"
  },
  btnSuccess: {
    display: 'block',
    width: '100%',
    background: '#2e7d32',
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    padding: '12px',
    fontSize: '14px',
    fontWeight: 'bold',
    cursor: 'pointer',
    marginTop: '12px',
    fontFamily: "'Courier New', monospace"
  },
  ok: { color: '#4ec9b0', fontSize: '12px', marginBottom: '10px' },
  err: {
    color: '#f48771',
    background: '#3a1d1d',
    padding: '8px',
    borderRadius: '4px',
    fontSize: '12px',
    marginTop: '10px'
  },
  resultBox: {
    marginTop: '20px',
    textAlign: 'center',
    borderTop: '1px dashed #3c3c3c',
    paddingTop: '18px'
  },
  nominal: { fontSize: '20px', color: '#4ec9b0', fontWeight: 'bold', marginBottom: '12px' },
  qrImg: {
    background: '#fff',
    padding: '10px',
    borderRadius: '8px',
    maxWidth: '250px',
    width: '100%'
  }
};
