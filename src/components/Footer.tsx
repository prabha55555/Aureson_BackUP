import { Link } from 'react-router-dom';
import { Instagram, Mail, MapPin, Phone } from 'lucide-react';
import { Brand } from './Header';
import NewsletterForm from './NewsletterForm';
import { useSite, useContent } from '../lib/content';

/*
 * Phones use a two-column grid so the footer is short: the newsletter card and the brand block span both columns, "Shop" and
 * "Get in touch" share a row (the contact column is a little wider so the email address fits on one line), and the long "Company" list runs in two columns (company pages, then policies) across the full width.
 * From 768 px the original four-column layout is unchanged. Only the visual order differs on phones (CSS `order`), not the markup order.
 */
export default function Footer() {
  const site = useSite(); const blurb = useContent('footer_blurb');
  return (
    <footer className="relative mt-16 overflow-hidden bg-lilac-100 text-ink md:mt-24">
      <div className="container-x relative grid grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] gap-x-5 gap-y-8 py-10 sm:gap-x-8 md:grid-cols-4 md:gap-10 md:py-16">
        <div className="col-span-2 rounded-3xl border border-ink/10 bg-white/80 p-5 md:col-span-4 md:p-8"><div className="mx-auto max-w-xl"><NewsletterForm /></div></div>
        <div className="col-span-2 md:col-span-1">
          <Brand />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-500 md:mt-4">{blurb}</p>
        </div>
        <div className="order-1 min-w-0 md:order-none">
          <h3 className="font-display text-sm font-semibold uppercase tracking-widest text-ink">Shop</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-500 md:mt-4">
            <li><Link className="hover:text-brand-600" to="/shop">All products</Link></li>
            <li><Link className="hover:text-brand-600" to="/custom-tshirts">Custom T-shirts</Link></li>
            <li><Link className="hover:text-brand-600" to="/bulk-enquiry">Bulk enquiry</Link></li>
            <li><Link className="hover:text-brand-600" to="/orders">Track order</Link></li>
          </ul>
        </div>
        <div className="order-3 col-span-2 md:order-none md:col-span-1">
          <h3 className="font-display text-sm font-semibold uppercase tracking-widest text-ink">Company</h3>
          <ul className="mt-3 grid grid-flow-col grid-rows-5 gap-x-5 gap-y-2 text-sm text-ink-500 md:mt-4 md:block md:space-y-2">
            <li><Link className="hover:text-brand-600" to="/services">Services</Link></li>
            <li><Link className="hover:text-brand-600" to="/about">About us</Link></li>
            <li><Link className="hover:text-brand-600" to="/reviews">Reviews</Link></li>
            <li><Link className="hover:text-brand-600" to="/faq">FAQs</Link></li>
            <li><Link className="hover:text-brand-600" to="/contact">Contact</Link></li>
            <li><Link className="hover:text-brand-600" to="/shipping-policy">Shipping policy</Link></li>
            <li><Link className="hover:text-brand-600" to="/returns-policy">Returns & refunds</Link></li>
            <li><Link className="hover:text-brand-600" to="/privacy-policy">Privacy policy</Link></li>
            <li><Link className="hover:text-brand-600" to="/terms">Terms & conditions</Link></li>
            <li><Link className="hover:text-brand-600" to="/cookies">Cookies policy</Link></li>
          </ul>
        </div>
        <div className="order-2 min-w-0 md:order-none">
          <h3 className="font-display text-sm font-semibold uppercase tracking-widest text-ink">Get in touch</h3>
          <ul className="mt-3 space-y-3 text-[13px] text-ink-500 md:mt-4 md:text-sm">
            <li className="flex gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-brand-500" /><span className="min-w-0">{site.address}</span></li>
            <li className="flex gap-2"><Phone size={16} className="mt-0.5 shrink-0 text-brand-500" /><a className="hover:text-brand-600" href={`tel:+${site.whatsapp}`}>{site.phone}</a></li>
            <li className="flex gap-2"><Mail size={16} className="mt-0.5 shrink-0 text-brand-500" /><a className="min-w-0 break-all hover:text-brand-600" href={`mailto:${site.email}`}>{site.email}</a></li>
            <li className="flex gap-2"><Instagram size={16} className="mt-0.5 shrink-0 text-brand-500" /><a className="min-w-0 break-all hover:text-brand-600" href={`https://instagram.com/${site.instagram}`} target="_blank" rel="noreferrer">@{site.instagram}</a></li>
          </ul>
          <a href={site.wa('Hi Aureson Apparels, I have an enquiry.')} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm mt-4 max-md:w-full md:mt-5">Chat on WhatsApp</a>
          {site.indiamart && <a href={site.indiamart} target="_blank" rel="noreferrer" className="btn glass-dark btn-sm mt-3 text-ink max-md:w-full">Find us on IndiaMART</a>}
        </div>
      </div>
      <div className="relative border-t border-ink/10 px-4 py-5 text-center text-xs text-ink-500">© {new Date().getFullYear()} Aureson Apparels. All rights reserved. · Online payments only (UPI, cards, net banking).</div>
    </footer>
  );
}
