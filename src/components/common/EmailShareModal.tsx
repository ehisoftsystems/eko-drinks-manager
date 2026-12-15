import React, { useEffect, useState } from 'react';
import { Mail, Copy, Check, FileDown, ExternalLink } from 'lucide-react';
import { ThemeTokens } from '../../utils/theme';
import { Modal } from './Modal';

interface EmailShareModalProps {
  open: boolean;
  onClose: () => void;
  defaultTo?: string;
  defaultSubject: string;
  defaultBody: string;
  theme: ThemeTokens;
  onDownloadPdf?: () => void;
}

export const EmailShareModal: React.FC<EmailShareModalProps> = ({
  open,
  onClose,
  defaultTo = '',
  defaultSubject,
  defaultBody,
  theme,
  onDownloadPdf,
}) => {
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState(defaultBody);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setTo(defaultTo);
      setSubject(defaultSubject);
      setBody(defaultBody);
      setCopied(false);
    }
  }, [defaultBody, defaultSubject, defaultTo, open]);

  const mailtoHref = `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;

  const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    to.trim()
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const handleCopyAll = async () => {
    const full = `To: ${to || '(recipient)'}\nSubject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback for restricted clipboard permissions
      const area = document.createElement('textarea');
      area.value = full;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Email Document"
      subtitle="Compose message, open Gmail/Mail app, copy text, or download PDF to attach"
      size="md"
    >
      <div className="space-y-3.5 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Recipient Email
          </label>
          <input
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="customer@example.com"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Subject
          </label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Message Body
          </label>
          <textarea
            rows={7}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
        </div>

        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
          <a
            href={gmailHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Compose in Gmail
          </a>

          <a
            href={mailtoHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            Default Mail App
          </a>

          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? 'Copied Email' : 'Copy Email'}
          </button>

          {onDownloadPdf && (
            <button
              type="button"
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF Attachment
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};
