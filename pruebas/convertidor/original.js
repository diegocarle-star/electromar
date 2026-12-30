// Copia literal de las funciones del convertidor publicado (convertidor-farmanexus.vercel.app), 11/11/2026.
module.exports = function (XLSX) {
    function normalizeKeys(row) {
      const out = {};
      for (const [k, v] of Object.entries(row)) {
        const key = String(k).replace(/^﻿/, '').trim();
        if (!(key in out) || out[key] === '') out[key] = v;
      }
      return out;
    }
    function cleanAscii(val) {
      return String(val ?? '')
        .replace(/Ñ/g, 'N')
        .replace(/ñ/g, 'n')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^\x20-\x7E]/g, '\x20');
    }
    function padLeft(val, len) {
      let s = cleanAscii(val).trim();
      if (s.length > len) s = s.slice(s.length - len);
      return s.padStart(len, '\x20');
    }
    function padRight(val, len) {
      let s = cleanAscii(val).trim();
      if (s.length > len) s = s.slice(0, len);
      return s.padEnd(len, '\x20');
    }
    function parseLocaleNumber(val) {
      if (typeof val === 'number') return isNaN(val) ? 0 : val;
      let s = String(val ?? '').trim();
      if (!s) return 0;
      if (s.includes('.') && s.includes(',')) {
        if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
          s = s.replace(/\./g, '').replace(',', '.');
        } else {
          s = s.replace(/,/g, '');
        }
      } else if (s.includes(',')) {
        s = s.replace(',', '.');
      }
      const n = parseFloat(s);
      return isNaN(n) ? 0 : n;
    }
    function parseExcelDate(raw) {
      if (raw === undefined || raw === null || raw === '') {
        return { d: '01', m: '01', y: '2026' };
      }
      if (typeof raw === 'number') {
        const dt = XLSX.SSF.parse_date_code(raw);
        return {
          d: String(dt.d).padStart(2, '0'),
          m: String(dt.m).padStart(2, '0'),
          y: String(dt.y)
        };
      }
      if (raw instanceof Date) {
        return {
          d: String(raw.getUTCDate()).padStart(2, '0'),
          m: String(raw.getUTCMonth() + 1).padStart(2, '0'),
          y: String(raw.getUTCFullYear())
        };
      }
      let s = String(raw).trim();
      if (/^\d{8}$/.test(s)) {
        return { y: s.slice(0, 4), m: s.slice(4, 6), d: s.slice(6, 8) };
      }
      let parts = s.split(/[\/\-T\s]/);
      if (parts.length >= 3) {
        if (parts[0].length === 4) {
          return {
            y: parts[0],
            m: parts[1].padStart(2, '0'),
            d: parts[2].slice(0, 2).padStart(2, '0')
          };
        } else {
          return {
            d: parts[0].padStart(2, '0'),
            m: parts[1].padStart(2, '0'),
            y: parts[2].slice(0, 4)
          };
        }
      }
      return { d: '01', m: '01', y: '2026' };
    }
    function formatDate10(raw, fmt) {
      const { d, m, y } = parseExcelDate(raw);
      if (fmt === 'YYYY-MM-DD') return `${y}-${m}-${d}`;
      return `${d}/${m}/${y}`;
    }
    function formatDec9(numVal) {
      const n = parseLocaleNumber(numVal);
      const fixed = n.toFixed(2);
      if (fixed.length > 9) return fixed.slice(0, 9);
      return fixed.padStart(9, '\x20');
    }
    function onlyDigits(val) {
      return String(val ?? '').replace(/\D/g, '');
    }
    function buildPresmedLine(row, dateFmt) {
      const dni = onlyDigits(row['AfiliadoDocumento'] ?? row['NumDoc'] ?? row['NroDocumento'] ?? '');
      const contra = onlyDigits(row['AfiliadoNumero'] ?? row['Contrato'] ?? '') || dni;
      const inte = onlyDigits(row['Integrante'] ?? '01').slice(-2).padStart(2, '0') || '01';
      const fVenta = formatDate10(row['FechaVentaDespacho'] ?? row['FechaVenta'], dateFmt);
      const fPresc = formatDate10(row['FechaPrescripcion'] ?? row['FechaVentaDespacho'], dateFmt);
      const ticket = onlyDigits(row['DespachoId'] ?? row['Ticket'] ?? '');
      const tipoRec = 'C';
      const trata = 'N';
      const matri = onlyDigits(row['MedicoMatricula'] ?? row['Matricula'] ?? '');
      const tipoMatri = 'N';
      const medico = cleanAscii(row['MedicoApellidoNombre'] ?? row['Medico'] ?? 'SIN NOMBRE').trim().toUpperCase();
      const receTotal = formatDec9(row['PVP_Total'] ?? row['Total'] ?? 0);
      const produ = onlyDigits(row['Registro'] ?? row['Alfabeta'] ?? '');
      const pvpUnit = Math.round(parseLocaleNumber(row['ImportePVP_Unitario'] ?? row['PrecioUnitario'] ?? row['PVP_Total'] ?? 0));
      const produPrecio = padLeft(String(pvpUnit), 6);
      const dtoVal = Math.round(parseLocaleNumber(row['PorcentajeObraSocial'] ?? row['Porcentaje'] ?? 40));
      const dtoApli = padLeft(String(dtoVal), 3);
      const cantiVal = Math.round(parseLocaleNumber(row['Envases'] ?? row['Cantidad'] ?? 1));
      const canti = padLeft(String(cantiVal), 2);
      const farma = onlyDigits(row['FarmaciaId'] ?? row['Farmacia'] ?? '');
      const gap = '\x20\x20';
      return (
        padRight(contra, 20) + padRight(inte, 2) + padRight(fVenta, 10) + padRight(fPresc, 10) +
        padLeft(ticket, 9) + padRight(tipoRec, 1) + padRight(trata, 1) + padLeft(matri, 6) +
        padRight(tipoMatri, 1) + padRight(medico, 50) + receTotal + padLeft(produ, 10) +
        produPrecio + dtoApli + canti + padLeft(farma, 5) + gap + padLeft(dni, 11)
      );
    }
    // Flujo del original: leer hoja Base, normalizar, filtrar, convertir, unir con \n.
    return function generar(data, dateFmt) {
      const wb = XLSX.read(data, { type: 'array', cellDates: false });
      const sheetName = wb.SheetNames.includes('Base') ? 'Base' : wb.SheetNames[0];
      const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { raw: true, defval: '' }).map(normalizeKeys);
      const rows = rawRows.filter(r => {
        const dni = onlyDigits(r['AfiliadoDocumento'] ?? r['NumDoc'] ?? r['NroDocumento'] ?? '');
        const farma = onlyDigits(r['FarmaciaId'] ?? r['Farmacia'] ?? '');
        return dni.length > 0 && farma.length > 0;
      });
      const lines = rows.map(r => buildPresmedLine(r, dateFmt));
      const invalid = lines.filter(l => l.length !== 158);
      return invalid.length > 0 ? '' : lines.join('\n');
    };
};
