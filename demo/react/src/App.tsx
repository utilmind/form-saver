/**
 * Demo application for the local development playground.
 *
 * The demo intentionally shows all public React usage styles:
 * - controlled state via useFormSaver and bind helpers;
 * - DOM auto-binding via useFormSaverDom;
 * - DOM auto-binding via FormSaverScope with asChild.
 *
 * Developer notes:
 * - Treat this file as demo-only code, not part of the published library API.
 * - Keep the scenarios here aligned with the README examples and storage tests.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { AppLink } from './app-link'
import {
    ABOUT_PATHNAME,
    DEFAULT_DEMO_TAB,
    DEMO_PATHNAME,
    type DemoPage,
    readDemoPageFromLocation,
    readDemoTabFromLocation,
    writeAboutPageToLocation,
    writeDemoTabToLocation
} from './demo-location'
import { type DemoTab, type RegisterDemoTabSave } from './demo-shared'
import pages from './pages.json'
import { ControlledBindTab } from './tab-controlled-bind'
import { DomHookTab } from './tab-dom-hook'
import { ScopeComponentTab } from './tab-scope-component'

const demoTabs: Array<{ id: DemoTab; label: string; description: string }> = [
    {
        id: 'controlled-bind',
        label: '1. Controlled bind',
        description: 'Typed React state via useFormSaver and bind helpers.'
    },
    {
        id: 'dom-hook',
        label: '2. DOM hook',
        description: 'Attach useFormSaverDom to an uncontrolled form ref.'
    },
    {
        id: 'scope-component',
        label: '3. Scope component',
        description: 'Use FormSaverScope asChild without adding a wrapper element.'
    }
]

interface DemoContentProps {
    activeTab: DemoTab
    onSelectTab: (tab: DemoTab) => void
    registerActiveTabSave: RegisterDemoTabSave
}

const DemoContent = ({ activeTab, onSelectTab, registerActiveTabSave }: DemoContentProps) => {
    const activeDescription = demoTabs.find((tab) => tab.id === activeTab)?.description

    return (
        <main className="app-shell">
            <section className="hero-card">
                <p className="eyebrow">FormSaver React Demo</p>
                <h1>React playground</h1>
                <p className="hero-text">
                    Edit a field and reload the page to restore it. Try each React API with its own
                    saved values. Use sample data only. Values appear in the URL.
                </p>
            </section>

            <nav className="tab-list" aria-label="FormSaver demo modes">
                {demoTabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={tab.id === activeTab ? 'tab-button is-active' : 'tab-button'}
                        aria-current={tab.id === activeTab ? 'page' : undefined}
                        onClick={() => {
                            onSelectTab(tab.id)
                        }}
                    >
                        <span>{tab.label}</span>
                        <small>{tab.description}</small>
                    </button>
                ))}
            </nav>

            {activeDescription && <p className="tab-summary">{activeDescription}</p>}

            {activeTab === DEFAULT_DEMO_TAB && (
                <ControlledBindTab registerSave={registerActiveTabSave} />
            )}
            {activeTab === 'dom-hook' && <DomHookTab registerSave={registerActiveTabSave} />}
            {activeTab === 'scope-component' && (
                <ScopeComponentTab registerSave={registerActiveTabSave} />
            )}
        </main>
    )
}

interface AboutContentProps {
    onViewDemo: () => void
}

const AboutContent = ({ onViewDemo }: AboutContentProps) => (
    <main className="about-page">
        <div className="about-content">
            <h1>About FormSaver React</h1>
            <p>
                Each example saves a separate draft in this browser. Return to the demo to restore
                the active example and its URL filters.
            </p>
            <p>
                <strong>FormSaver</strong>, React hook package
                <br />
                (c) 2008–2026,{' '}
                <a
                    href="https://github.com/utilmind/form-saver/"
                    className="outlink"
                    target="_blank"
                    rel="noreferrer"
                >
                    utilmind
                </a>
            </p>

            <p>
                <AppLink href={DEMO_PATHNAME} onNavigate={onViewDemo}>
                    View demo
                </AppLink>
            </p>
        </div>
    </main>
)

export const App = () => {
    const [page, setPage] = useState<DemoPage>(() => readDemoPageFromLocation())
    const [activeTab, setActiveTab] = useState<DemoTab>(() => readDemoTabFromLocation())
    const saveActiveTabRef = useRef<(() => void) | null>(null)

    useEffect(() => {
        const { title, description, path } = pages[page]
        document.title = title
        document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
        for (const tag of document.querySelectorAll(
            'meta[name="description"], meta[property="og:description"]'
        )) {
            tag.setAttribute('content', description)
        }
        const url = 'https://form-saver.utilmind.com' + path
        document.querySelector('link[rel="canonical"]')?.setAttribute('href', url)
        document.querySelector('meta[property="og:url"]')?.setAttribute('content', url)
    }, [page])

    useEffect(() => {
        const handlePopState = (): void => {
            const nextPage = readDemoPageFromLocation()

            setPage(nextPage)
            if (nextPage === 'demo') {
                setActiveTab(readDemoTabFromLocation())
            }
        }

        window.addEventListener('popstate', handlePopState)

        return () => {
            window.removeEventListener('popstate', handlePopState)
        }
    }, [])

    const registerActiveTabSave = useCallback<RegisterDemoTabSave>((saveForm): void => {
        saveActiveTabRef.current = saveForm
    }, [])

    const handleSelectTab = useCallback(
        (tab: DemoTab): void => {
            if (tab === activeTab) {
                return
            }

            // Flush debounced form changes before the active tab unmounts.
            saveActiveTabRef.current?.()
            writeDemoTabToLocation(tab)
            setActiveTab(tab)
        },
        [activeTab]
    )

    const handleViewAbout = useCallback((): void => {
        if (page === 'about') {
            return
        }

        // Persist the current form before removing its settings from the URL.
        saveActiveTabRef.current?.()
        writeAboutPageToLocation()
        setPage('about')
    }, [page])

    const handleViewDemo = useCallback((): void => {
        if (page === 'demo') {
            return
        }

        writeDemoTabToLocation(activeTab)
        setPage('demo')
    }, [activeTab, page])

    return (
        <div className="site-shell">
            {page === 'demo' ? (
                <DemoContent
                    activeTab={activeTab}
                    onSelectTab={handleSelectTab}
                    registerActiveTabSave={registerActiveTabSave}
                />
            ) : (
                <AboutContent onViewDemo={handleViewDemo} />
            )}

            <footer className="site-navigation" aria-label="Demo pages">
                <AppLink
                    href={DEMO_PATHNAME}
                    aria-current={page === 'demo' ? 'page' : undefined}
                    onNavigate={handleViewDemo}
                >
                    Demo
                </AppLink>
                <span aria-hidden="true">|</span>
                <AppLink
                    href={ABOUT_PATHNAME}
                    aria-current={page === 'about' ? 'page' : undefined}
                    onNavigate={handleViewAbout}
                >
                    About
                </AppLink>
            </footer>
        </div>
    )
}
