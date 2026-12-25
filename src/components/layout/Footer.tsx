import { ArrowUpRight, Mail, MapPin, MessageCircle, Phone } from "lucide-react"
import { Link } from "react-router-dom"

import { FacebookIcon, InstagramIcon, LinkedinIcon, TiktokIcon, YoutubeIcon } from "@/components/icons/SocialIcons"
import { COMPANY } from "@/data/company"
import { useSettings } from "@/hooks/use-checkout"
import { useSiteContent } from "@/hooks/use-site-content"
import { clampFooterLogoHeight, DEFAULT_FOOTER_BADGES, DEFAULT_FOOTER_LOGO_HEIGHT } from "@/lib/logo-size"
import { officesFrom } from "@/lib/offices"

/** Each network in its own colour — a grey icon row reads as decoration. */
const SOCIAL_BRAND: Record<string, string> = {
  Facebook: "#1877F2",
  Instagram: "#E4405F",
  YouTube: "#FF0000",
  LinkedIn: "#0A66C2",
  TikTok: "#111827",
}

const shopLinks = [
  { label: "Solar Packages", to: "/packages" },
  { label: "Solar Panels", to: "/category/solar-panels" },
  { label: "Inverters", to: "/category/inverters" },
  { label: "Batteries", to: "/category/batteries" },
  { label: "MCB & MCCB", to: "/category/mcb-mccb" },
  { label: "Cables & Switchgear", to: "/category/cables-wires" },
]
// Every one of these used to point at /products, which sent people looking for
// their order to the catalogue.
const serviceLinks = [
  { label: "Track order", to: "/track-order" },
  { label: "Returns", to: "/contact" },
  { label: "Warranty", to: "/contact" },
  { label: "FAQ", to: "/contact" },
]
const companyLinks = [
  { label: "About Us", to: "/about" },
  { label: "Contact", to: "/contact" },
  { label: "Article", to: "/blog" },
  { label: "Wholesale & Dealer", to: "/wholesale" },
  { label: "Free Solar Assessment", to: "/solar-assessment" },
  { label: "Get Free Quotation", to: "/get-quotation" },
]

export function Footer() {
  const { data: settings } = useSettings()
  const { data: cms } = useSiteContent()
  const whatsappNumber = settings?.whatsapp_number || COMPANY.whatsappIntl
  const phone = settings?.support_phone || COMPANY.phone
  const email = settings?.contact_email || COMPANY.email
  const logo = cms ? cms.footer_logo_url || "/logo.png" : null
  const logoHeight = clampFooterLogoHeight(cms?.footer_logo_height || DEFAULT_FOOTER_LOGO_HEIGHT)
  // The admin's list wins once they have saved one; until then the original three show.
  const badges = cms?.footer_badges && cms.footer_badges.length > 0 ? cms.footer_badges : DEFAULT_FOOTER_BADGES
  const description =
    cms?.footer_description ||
    "Genuine solar & electrical products with engineered reliability — powering homes and businesses across Bangladesh with clean, renewable energy."
  const designedBy = cms?.footer_designed_by || "AbrarIT"
  // The credit text is editable in the CMS; only Abrar IT's own name links to its site.
  const isAbrarIt = /^abrar\s*it$/i.test(designedBy.trim())
  const showrooms = officesFrom(cms)

  const socialLinks = [
    { url: settings?.facebook_url, icon: FacebookIcon, label: "Facebook" },
    { url: settings?.instagram_url, icon: InstagramIcon, label: "Instagram" },
    { url: settings?.youtube_url, icon: YoutubeIcon, label: "YouTube" },
    { url: settings?.linkedin_url, icon: LinkedinIcon, label: "LinkedIn" },
    { url: settings?.tiktok_url, icon: TiktokIcon, label: "TikTok" },
  ].filter((s): s is typeof s & { url: string } => !!s.url)

  return (
    <footer className="relative overflow-hidden bg-[image:var(--footer-bg)] text-[var(--footer-text)] transition-colors">
      {/* top brand-gradient accent line */}
      <div className="h-1 w-full bg-[linear-gradient(90deg,#0352AF,#FA9104_50%,#3F8F0C)]" />
      {/* ambient glows */}
      <div
        className="pointer-events-none absolute -left-[8%] top-[6%] size-[420px] rounded-full opacity-20 blur-[60px]"
        style={{ background: "radial-gradient(circle,#0352AF 0%,transparent 70%)" }}
      />
      <div
        className="pointer-events-none absolute -right-[6%] bottom-[4%] size-[380px] rounded-full opacity-[0.18] blur-[60px]"
        style={{ background: "radial-gradient(circle,#3F8F0C 0%,transparent 70%)" }}
      />

      <div className="relative mx-auto max-w-[1280px] px-4 pb-6 pt-10 sm:px-6">
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
          {/* Brand + contact + social */}
          <div className="lg:col-span-4">
            {/* The lockup already carries the name, so no typed wordmark beside it. */}
            {logo ? (
              <img
                src={logo}
                alt="Rising Sun Power BD"
                style={{ height: logoHeight }}
                className="w-auto max-w-full object-contain"
              />
            ) : (
              <div style={{ height: logoHeight }} aria-hidden />
            )}
            <p className="mt-3 max-w-[320px] text-[13px] leading-relaxed text-[var(--footer-muted)]">{description}</p>

            <div className="mt-4 flex flex-col gap-1.5">
              <ContactChip icon={Phone} href={`tel:${phone.replace(/\s|-/g, "")}`} label={phone} />
              <ContactChip icon={Mail} href={`mailto:${email}`} label={email} />
              <ContactChip
                icon={MessageCircle}
                href={`https://wa.me/${whatsappNumber}`}
                label="Chat on WhatsApp"
                external
                accent
              />
            </div>

            {socialLinks.length > 0 && (
              <div className="mt-4 flex items-center gap-2.5">
                {socialLinks.map((s) => (
                  <a
                    key={s.label}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={s.label}
                    style={{ background: SOCIAL_BRAND[s.label] ?? "var(--footer-card)" }}
                    className="flex size-11 items-center justify-center rounded-full text-white shadow-[0_6px_16px_rgba(0,0,0,.25)] transition-transform duration-200 hover:-translate-y-0.5 hover:brightness-110"
                  >
                    <s.icon className="size-[22px]" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:col-span-5">
            <FooterCol title="Shop" links={shopLinks} />
            <FooterCol title="Customer Service" links={serviceLinks} />
            <FooterCol title="Company" links={companyLinks} />
          </div>

          {/* Showrooms */}
          <div className="lg:col-span-3">
            <div className="mb-3 font-heading text-sm font-bold uppercase tracking-wide text-[var(--footer-heading)]">Our Offices</div>
            <div className="flex flex-col gap-2.5">
              {showrooms.map((s) => (
                <ShopAddress key={s.name} name={s.name} address={s.address} />
              ))}
            </div>
          </div>
        </div>

        {/* Registrations and reviews */}
        <div className="mt-7 flex flex-col items-center gap-4 rounded-2xl border border-[var(--footer-border)] bg-[var(--footer-card)] px-5 py-5">
          <span className="text-[13px] font-semibold text-[var(--footer-text)]">Registered &amp; trusted</span>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {badges.map((badge, i) => (
              <span
                key={`${badge.url}-${i}`}
                title={badge.alt}
                style={{ height: Math.max(badge.height, 32) + 16 }}
                className="flex items-center justify-center overflow-hidden rounded-xl bg-white px-3 shadow-[0_6px_16px_rgba(0,0,0,.18)]"
              >
                <img
                  src={badge.url}
                  alt={badge.alt}
                  loading="lazy"
                  style={{ height: badge.height, transform: badge.zoom ? `scale(${badge.zoom})` : undefined }}
                  className="w-auto object-contain"
                />
              </span>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--footer-border)] pt-5">
          <span className="text-[12.5px] text-[var(--footer-muted)]">
            © {new Date().getFullYear()} Rising Sun Power BD. All rights reserved.
          </span>
          {designedBy && (
            <span className="text-[12.5px] text-[var(--footer-muted)]">
              Design by:{" "}
              {isAbrarIt ? (
                <a
                  href="https://abrarit.com/"
                  target="_blank"
                  rel="noopener"
                  className="font-bold text-orange-500 no-underline hover:underline"
                >
                  AbrarIT
                </a>
              ) : (
                <b className="text-orange-500">{designedBy}</b>
              )}
            </span>
          )}
        </div>
      </div>
    </footer>
  )
}

function ContactChip({
  icon: Icon,
  href,
  label,
  external,
  accent,
}: {
  icon: typeof Phone
  href: string
  label: string
  external?: boolean
  accent?: boolean
}) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className="group inline-flex w-fit items-center gap-2.5 py-1 text-[13.5px] font-medium text-[var(--footer-text)] no-underline transition-colors hover:text-[var(--footer-heading)]"
    >
      <span
        className={
          accent
            ? "flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#25D366]/20 text-[#3ee27f]"
            : "flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--footer-card)] text-[var(--footer-accent)]"
        }
      >
        <Icon className="size-[15px]" />
      </span>
      {label}
    </a>
  )
}

function FooterCol({
  title,
  links,
}: {
  title: string
  links: { label: string; to: string }[]
}) {
  return (
    <div>
      <div className="mb-4 font-heading text-sm font-bold uppercase tracking-wide text-[var(--footer-heading)]">{title}</div>
      <div className="flex flex-col gap-2.5">
        {links.map((link) => (
          <Link
            key={link.label}
            to={link.to}
            className="group inline-flex w-fit items-center gap-1 py-1.5 text-[13.5px] text-[var(--footer-muted)] no-underline transition-colors hover:text-orange-500"
          >
            <ArrowUpRight className="size-0 opacity-0 transition-all duration-200 group-hover:size-3.5 group-hover:opacity-100" />
            {link.label}
          </Link>
        ))}
      </div>
    </div>
  )
}

function ShopAddress({ name, address }: { name: string; address: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-[var(--footer-border)] bg-[var(--footer-card)] p-3 transition-colors">
      <MapPin className="mt-0.5 size-[18px] shrink-0 text-orange-500" />
      <div className="text-[13px] leading-relaxed text-[var(--footer-muted)]">
        <b className="text-[var(--footer-heading)]">{name}</b>
        <br />
        {address}
      </div>
    </div>
  )
}

