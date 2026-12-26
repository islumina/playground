import { mount } from 'svelte'
import App from './ui/App.svelte'
import { lang } from './core/text.ts'

document.documentElement.lang = lang === 'zh' ? 'zh-Hant-TW' : 'en'
mount(App, { target: document.body })
