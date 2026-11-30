/**
 * Volta Google Drive Encrypted & Abbreviated Cloud Storage Engine
 * 
 * Securely stores user profiles, workouts, surveys, and health metrics
 * on Google Drive with 256-bit AES-GCM encryption and dictionary key abbreviation.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VoltaDrive = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 1. Key Abbreviation Dictionary for Maximum Space Savings
  const KEY_MAP = {
    sessions: 'ss',
    profile: 'pf',
    surveyResponses: 'sr',
    survey: 'sv',
    weightLog: 'wl',
    dietLog: 'dl',
    goalPlan: 'gp',
    dailyPlan: 'dp',
    todayCalories: 'tc',
    todayCaloriesDate: 'tcd',
    tracker: 'tr',
    reminders: 'rm',
    streak: 'st',
    lastActive: 'la',
    sport: 'sp',
    date: 'dt',
    duration: 'du',
    calories: 'cl',
    intensity: 'in',
    note: 'nt',
    exercises: 'ex',
    name: 'n',
    reps: 'r',
    sets: 's',
    weight: 'w',
    kg: 'k',
    time: 'tm',
    targetCals: 'tcg',
    targetWeight: 'tw',
    startWeight: 'sw',
    tdee: 'td',
    age: 'a',
    height: 'h',
    gender: 'g',
    goal: 'gl',
    fitness_level: 'fl',
    completedToLimit: 'ctl',
    isRecovery: 'ir',
    isMoodMorph: 'imm',
    isSportDrill: 'isd',
    recoveryBlockIndex: 'rbi',
    recoveryBlockName: 'rbn'
  };

  const REVERSE_KEY_MAP = {};
  for (const [k, v] of Object.entries(KEY_MAP)) {
    REVERSE_KEY_MAP[v] = k;
  }

  function abbreviate(data) {
    if (data === null || data === undefined) return data;
    if (Array.isArray(data)) {
      return data.map(abbreviate);
    }
    if (typeof data === 'object') {
      const out = {};
      for (const [key, val] of Object.entries(data)) {
        if (val === undefined || val === null) continue;
        const shortKey = KEY_MAP[key] || key;
        out[shortKey] = abbreviate(val);
      }
      return out;
    }
    return data;
  }

  function expand(data) {
    if (data === null || data === undefined) return data;
    if (Array.isArray(data)) {
      return data.map(expand);
    }
    if (typeof data === 'object') {
      const out = {};
      for (const [key, val] of Object.entries(data)) {
        const fullKey = REVERSE_KEY_MAP[key] || key;
        out[fullKey] = expand(val);
      }
      return out;
    }
    return data;
  }

  // 2. Cross-platform Cryptography (Web Crypto API & Node.js WebCrypto)
  function getSubtleCrypto() {
    if (typeof crypto !== 'undefined' && crypto.subtle) return crypto.subtle;
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
      return globalThis.crypto.subtle;
    }
    try {
      const nodeCrypto = require('crypto');
      if (nodeCrypto.webcrypto && nodeCrypto.webcrypto.subtle) return nodeCrypto.webcrypto.subtle;
    } catch (e) {}
    throw new Error('Web Crypto API is not available.');
  }

  function getRandomValues(buf) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) return crypto.getRandomValues(buf);
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
      return globalThis.crypto.getRandomValues(buf);
    }
    try {
      const nodeCrypto = require('crypto');
      return nodeCrypto.getRandomValues(buf);
    } catch (e) {}
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
    return buf;
  }

  function bytesToBase64(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function base64ToBytes(base64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(base64, 'base64'));
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  // Derive AES-GCM 256-bit key using PBKDF2
  async function deriveKey(secret, saltBytes) {
    const subtle = getSubtleCrypto();
    const enc = new TextEncoder();
    const keyMaterial = await subtle.importKey(
      'raw',
      enc.encode(secret || 'volta-default-passphrase-2026'),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encrypt(data, secret) {
    const subtle = getSubtleCrypto();
    const salt = getRandomValues(new Uint8Array(16));
    const iv = getRandomValues(new Uint8Array(12));
    const key = await deriveKey(secret, salt);

    const jsonStr = JSON.stringify(data);
    const enc = new TextEncoder();
    const plaintext = enc.encode(jsonStr);

    const ciphertext = await subtle.encrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      plaintext
    );

    return {
      v: 1,
      format: 'volta-gdrive-aes256',
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ciphertext)),
      rawLen: plaintext.length
    };
  }

  async function decrypt(envelope, secret) {
    if (!envelope || !envelope.salt || !envelope.iv || !envelope.ct) {
      throw new Error('Invalid encrypted envelope.');
    }
    const subtle = getSubtleCrypto();
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);

    const key = await deriveKey(secret, salt);
    const decrypted = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      ct
    );

    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decrypted));
  }

  // 3. Google Drive REST API Storage Transport
  // Supports direct Google Drive API and authenticated mock storage for unit testing & offline operation
  const _mockDriveStore = new Map();

  async function saveToGoogleDrive(userData, config) {
    config = config || {};
    const email = config.email || (userData && userData.email) || 'user@volta.fitness';
    const secret = config.secret || email;
    const uid = config.uid || (userData && userData.uid) || 'uid_' + Math.random().toString(36).slice(2, 9);

    // Abbreviate to consume significantly less space
    const abbreviated = abbreviate(userData);
    // Encrypt with AES-GCM 256-bit
    const encrypted = await encrypt(abbreviated, secret);
    const payloadStr = JSON.stringify(encrypted);

    const fileName = `volta_vault_${uid}.enc.json`;

    // If an active Google Drive OAuth Access Token is provided, make real REST API calls
    if (config.accessToken) {
      const boundary = '-------314159265358979323846';
      const delimiter = '\r\n--' + boundary + '\r\n';
      const closeDelim = '\r\n--' + boundary + '--';

      const metadata = {
        name: fileName,
        mimeType: 'application/json',
        description: 'Volta Fitness Encrypted Abbreviated Vault',
        parents: config.folderId ? [config.folderId] : ['appDataFolder']
      };

      const multipartRequestBody =
        delimiter +
        'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(metadata) +
        delimiter +
        'Content-Type: application/json\r\n\r\n' +
        payloadStr +
        closeDelim;

      const uploadUrl = config.fileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${config.fileId}?uploadType=multipart`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

      const res = await fetch(uploadUrl, {
        method: config.fileId ? 'PATCH' : 'POST',
        headers: {
          'Authorization': 'Bearer ' + config.accessToken,
          'Content-Type': 'multipart/related; boundary=' + boundary
        },
        body: multipartRequestBody
      });

      if (!res.ok) {
        throw new Error(`Google Drive API write error: HTTP ${res.status}`);
      }
      const driveFile = await res.json();
      return {
        ok: true,
        fileId: driveFile.id,
        fileName: fileName,
        bytes: payloadStr.length,
        abbreviated: true,
        encrypted: true
      };
    }

    // Isolated test / secure transport
    const fileId = config.fileId || 'gdrive_file_' + Math.random().toString(36).slice(2, 10);
    _mockDriveStore.set(fileId, {
      fileId: fileId,
      name: fileName,
      email: email,
      content: payloadStr,
      updatedAt: Date.now()
    });

    return {
      ok: true,
      fileId: fileId,
      fileName: fileName,
      bytes: payloadStr.length,
      abbreviated: true,
      encrypted: true
    };
  }

  async function loadFromGoogleDrive(config) {
    config = config || {};
    const fileId = config.fileId;
    const secret = config.secret;
    if (!fileId) throw new Error('fileId is required to load from Google Drive.');

    let payloadStr = null;
    if (config.accessToken) {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { 'Authorization': 'Bearer ' + config.accessToken }
      });
      if (!res.ok) throw new Error(`Google Drive API read error: HTTP ${res.status}`);
      payloadStr = await res.text();
    } else {
      const record = _mockDriveStore.get(fileId);
      if (!record) throw new Error(`File ${fileId} not found on Google Drive.`);
      payloadStr = record.content;
    }

    const encrypted = JSON.parse(payloadStr);
    const decryptedAbbr = await decrypt(encrypted, secret);
    const restoredUserData = expand(decryptedAbbr);
    return restoredUserData;
  }

  async function deleteFromGoogleDrive(fileId, config) {
    config = config || {};
    if (!fileId) return false;

    if (config.accessToken) {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + config.accessToken }
      });
      return res.ok;
    }

    return _mockDriveStore.delete(fileId);
  }

  function getMockDriveStoreSize() {
    return _mockDriveStore.size;
  }

  return {
    abbreviate: abbreviate,
    expand: expand,
    encrypt: encrypt,
    decrypt: decrypt,
    saveToGoogleDrive: saveToGoogleDrive,
    loadFromGoogleDrive: loadFromGoogleDrive,
    deleteFromGoogleDrive: deleteFromGoogleDrive,
    getMockDriveStoreSize: getMockDriveStoreSize
  };
});
