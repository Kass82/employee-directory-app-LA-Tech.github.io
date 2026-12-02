/* Dependency-free CSV import/export. No files leave this browser until Import is confirmed. */
(function (root) {
    'use strict';
    const fields = ['name', 'title', 'department', 'email', 'location', 'bio', 'skills'];
    const required = fields.slice(0, 4);
    function parse(text) {
        if (text.length > 1048576) throw Error('Choose a CSV smaller than 1 MB.');
        text = text.replace(/^\uFEFF/, '');
        const rows = []; let row = [], value = '', quoted = false, closed = false;
        function field() { row.push(value); value = ''; closed = false; }
        function line() { field(); if (row.some(v => v.trim())) rows.push(row); row = []; }
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (quoted) {
                if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
                else if (c === '"') { quoted = false; closed = true; }
                else value += c;
            } else if (c === ',') field();
            else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; line(); }
            else if (c === '"' && !value && !closed) quoted = true;
            else if (closed || c === '"') throw Error('Invalid CSV quoting. Use the downloadable template.');
            else value += c;
            if (rows.length > 251) throw Error('Import up to 250 employees at a time.');
        }
        if (quoted) throw Error('A quoted CSV field is not closed.');
        if (value || row.length || closed) line();
        if (rows.length < 2) throw Error('Include a header and at least one employee.');
        const headers = rows.shift().map(v => v.trim().toLowerCase());
        if (new Set(headers).size !== headers.length || headers.some(h => !fields.includes(h))) throw Error('Use each template column once; extra columns are not supported.');
        if (required.some(h => !headers.includes(h))) throw Error('Required columns: name, title, department, email.');
        if (rows.length > 250) throw Error('Import up to 250 employees at a time.');
        return rows.map((values, i) => {
            if (values.length !== headers.length) throw Error(`Row ${i + 2}: column count does not match the header.`);
            const record = Object.fromEntries(fields.map(f => [f, '']));
            headers.forEach((h, j) => { record[h] = values[j].trim(); });
            record.email = record.email.toLowerCase();
            record.skills = record.skills.split(';').map(v => v.trim()).filter(Boolean);
            return record;
        });
    }
    function validate(record) {
        const limits = { name: 120, title: 120, department: 80, email: 254, location: 160, bio: 2000 };
        for (const field of required) if (!String(record[field] || '').trim()) return `${field} is required`;
        for (const [field, limit] of Object.entries(limits)) if (String(record[field] || '').length > limit) return `${field} must be ${limit} characters or fewer`;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) return 'enter a valid email';
        if (!Array.isArray(record.skills) || record.skills.length > 20 || record.skills.some(v => typeof v !== 'string' || v.length > 80)) return 'use up to 20 skills, at most 80 characters each';
        return '';
    }
    function preview(text, existing) {
        const rows = parse(text), seen = new Set((existing || []).map(p => p.email.trim().toLowerCase()));
        return rows.map((record, i) => {
            let error = validate(record);
            const email = record.email.trim().toLowerCase();
            if (seen.has(email)) error = error || 'email already exists in this workspace or CSV';
            seen.add(email);
            return { row: i + 2, record, error };
        });
    }
    function serialize(people) {
        const quote = value => {
            let text = String(value ?? '');
            // Neutralize spreadsheet formulas, including leading whitespace/control characters.
            if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
            return '"' + text.replace(/"/g, '""') + '"';
        };
        return '\uFEFF' + [fields, ...people.map(p => fields.map(f => f === 'skills' ? (p.skills || []).join('; ') : p[f]))]
            .map(row => row.map(quote).join(',')).join('\r\n');
    }
    const api = Object.freeze({ parse, preview, validate, serialize, fields });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.WorkspaceCSV = api;
})(typeof window !== 'undefined' ? window : this);
