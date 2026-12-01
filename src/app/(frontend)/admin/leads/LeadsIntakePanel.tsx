'use client';

import { useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { addLeadManualAction, importCsvAction } from './import-actions';
import { emptyFormState, type FormState } from '@/lib/form';
import { EmailField } from '@/components/forms/EmailField';
import f from '@/components/forms/forms.module.css';
import a from '../../auth.module.css';
import s from '../admin.module.css';

/** Kept when refused; emptied once it has gone in, ready for the next. */
const done = (st: FormState) => Boolean(st.ok);

export function LeadsIntakePanel() {
  const [open, setOpen] = useState<'none' | 'csv' | 'manual'>('none');
  const [csvState, , csvPending, csvForm] = useKeptForm(importCsvAction, emptyFormState, { resetWhen: done });
  const [manState, , manPending, manForm] = useKeptForm(addLeadManualAction, emptyFormState, { resetWhen: done });

  return (
    <div style={{ marginBottom: 24 }}>
      <div className={s.quickLinks}>
        <button type="button" className={f.btnPrimary} onClick={() => setOpen(open === 'csv' ? 'none' : 'csv')}>
          Import CSV
        </button>
        <button type="button" className={f.btnGhost} onClick={() => setOpen(open === 'manual' ? 'none' : 'manual')}>
          + Add lead manually
        </button>
      </div>

      {open === 'csv' && (
        <div className={a.card} style={{ marginTop: 14 }}>
          {csvState.error && <p className={f.error}>{csvState.error}</p>}
          {csvState.ok && <p className={f.success}>{csvState.message}</p>}
          <p className={f.hint} style={{ marginBottom: 12 }}>
            Export your leads from Facebook (Meta Business Suite → Leads Center →
            Download, or Ads Manager) and upload the CSV. Duplicate rows (same
            Facebook lead id) are skipped automatically.
          </p>
          <form {...csvForm}>
            <label className={f.field}>
              <span className={f.label}>Leads CSV</span>
              <input className={f.input} type="file" name="csv" accept=".csv,text/csv" required />
            </label>
            <button className={f.btnPrimary} type="submit" disabled={csvPending}>
              {csvPending ? 'Importing…' : 'Import'}
            </button>
          </form>
        </div>
      )}

      {open === 'manual' && (
        <div className={a.card} style={{ marginTop: 14 }}>
          {manState.error && <p className={f.error}>{manState.error}</p>}
          {manState.ok && <p className={f.success}>{manState.message}</p>}
          <form {...manForm}>
            <div className={a.row2}>
              <label className={f.field}>
                <span className={f.label}>Full name</span>
                <input className={f.input} name="full_name" required />
              </label>
              <label className={f.field}>
                <span className={f.label}>Phone</span>
                <input className={f.input} name="phone" />
              </label>
              {/* A lead's address, not the operator's — see NewJobForm. */}
              <EmailField name="email" autoComplete="off" />
              <label className={f.field}>
                <span className={f.label}>Postcode</span>
                <input className={f.input} name="postcode" />
              </label>
            </div>
            <label className={f.field}>
              <span className={f.label}>What they want</span>
              <textarea className={f.textarea} name="job_hint" placeholder="e.g. Paddock topping, ~4 acres, overgrown" />
            </label>
            <button className={f.btnPrimary} type="submit" disabled={manPending}>
              {manPending ? 'Adding…' : 'Add to queue'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
