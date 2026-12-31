import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  Bot,
  ChartNoAxesColumnIncreasing,
  Check,
  Cpu,
  GitBranch,
  LockKeyhole,
  Network,
  Sparkles,
} from 'lucide-react';
import { Brand } from '@/components/brand';

const navigation = [
  { label: 'Home', href: '#home' },
  { label: 'About', href: '#about' },
  { label: 'Features', href: '#features' },
  { label: 'Benefits', href: '#benefits' },
  { label: 'Contact', href: '#contact' },
];

const features = [
  {
    title: 'Secure & Multi-Tenant',
    description: 'Keep your data safe with role-based access and tenant isolation.',
    icon: LockKeyhole,
    tone: 'blue',
  },
  {
    title: 'AI Agent Builder',
    description: 'Create and configure AI agents with your knowledge.',
    icon: Cpu,
    tone: 'green',
  },
  {
    title: 'Workflow Automation',
    description: 'Design workflows with approvals and scheduled tasks.',
    icon: Network,
    tone: 'purple',
  },
  {
    title: 'Insights & Monitoring',
    description: 'Track usage and monitor performance in real time.',
    icon: ChartNoAxesColumnIncreasing,
    tone: 'orange',
  },
];

function AssistantIllustration() {
  return (
    <div className="landing-art" aria-label="Illustration of an AI assistant and platform tools" role="img">
      <div className="landing-art-glow" />
      <div className="landing-float landing-float-agents">
        <Bot aria-hidden="true" />
        <span>AI Agents</span>
      </div>
      <div className="landing-float landing-float-knowledge">
        <Sparkles aria-hidden="true" />
        <span>Knowledge</span>
      </div>
      <div className="landing-float landing-float-workflows">
        <GitBranch aria-hidden="true" />
        <span>Workflows</span>
      </div>
      <div className="landing-float landing-float-insights">
        <ChartNoAxesColumnIncreasing aria-hidden="true" />
        <span>Insights</span>
      </div>
      <div className="landing-bot-shadow" />
      <div className="landing-bot">
        <span className="landing-bot-antenna" />
        <div className="landing-bot-ear landing-bot-ear-left" />
        <div className="landing-bot-ear landing-bot-ear-right" />
        <div className="landing-bot-head">
          <div className="landing-bot-face">
            <span />
            <span />
          </div>
        </div>
        <div className="landing-bot-neck" />
        <div className="landing-bot-body">
          <span className="landing-bot-mark"><Sparkles aria-hidden="true" /></span>
        </div>
        <div className="landing-bot-laptop"><span>AGENTSPHERE</span></div>
      </div>
      <span className="landing-art-star landing-art-star-one">✦</span>
      <span className="landing-art-star landing-art-star-two">✦</span>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-main">
          <Brand className="landing-brand" />
          <div className="landing-auth-links">
            <Link className="landing-login" href="/login"><span aria-hidden="true">↗</span> Login</Link>
            <Link className="landing-register" href="/register"><span aria-hidden="true">＋</span> Register</Link>
          </div>
        </div>
        <nav aria-label="Main navigation" className="landing-nav">
          {navigation.map((item, index) => (
            <a className={index === 0 ? 'is-current' : undefined} href={item.href} key={item.label}>
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <main>
        <section className="landing-hero" id="home">
          <div className="landing-hero-inner">
            <div className="landing-copy" id="about">
              <span className="landing-eyebrow"><Sparkles size={16} aria-hidden="true" /> AI-powered platform</span>
              <h1>Agent<span>Sphere</span></h1>
              <h2>Build, manage and run AI agents with ease</h2>
              <p>
                A powerful multi-tenant platform to create intelligent agents, automate workflows
                and unlock the power of AI for your organization.
              </p>
              <div className="landing-actions">
                <Link className="landing-button landing-button-primary" href="/register">
                  Get Started <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <a className="landing-button landing-button-secondary" href="#features">
                  Learn More <ArrowDown size={17} aria-hidden="true" />
                </a>
              </div>
            </div>
            <AssistantIllustration />
          </div>
        </section>

        <section className="landing-features" id="features">
          <div className="landing-section-heading">
            <span className="landing-eyebrow">Why AgentSphere?</span>
            <h2>Everything you need in <span>one platform</span></h2>
            <p>Build smarter, automate faster and grow securely.</p>
          </div>
          <div className="landing-feature-grid" id="benefits">
            {features.map(({ title, description, icon: Icon, tone }) => (
              <article className="landing-feature-card" key={title}>
                <span className={`landing-feature-icon tone-${tone}`}><Icon size={31} strokeWidth={2.2} aria-hidden="true" /></span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="landing-benefit-line">
            <Check size={17} aria-hidden="true" /> One secure workspace to build, automate and understand your AI operations.
          </div>
        </section>
      </main>

      <footer className="landing-footer" id="contact">
        <Brand className="landing-brand landing-footer-brand" />
        <p>© {new Date().getFullYear()} AgentSphere. All rights reserved.</p>
        <Link href="/register" className="landing-footer-link">Start building <ArrowRight size={15} aria-hidden="true" /></Link>
      </footer>
    </div>
  );
}
