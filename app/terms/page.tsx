import Link from 'next/link';
import { TERMS_VERSION, TermsText } from '@/components/TermsGate';
import { Back } from '@/components/icons';

export const metadata = { title: 'Terms of use · Crowd Perps' };

export default function TermsPage() {
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <Link href="/security" className="back"><Back size={18} /> Security</Link>
      <h1 className="page-title">Terms of use</h1>
      <p className="sub" style={{ margin: 0 }}>Version {TERMS_VERSION}</p>
      <div className="card terms-body" style={{ padding: '6px 20px 18px' }}><TermsText /></div>
    </div>
  );
}
