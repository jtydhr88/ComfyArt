import kitEn from '../actionkit/locales/en.json'
import kitZh from '../actionkit/locales/zh.json'
import { setMessages } from '../i18n'
import workflowsEn from '../locales/custom-workflows/en.json'
import workflowsZh from '../locales/custom-workflows/zh.json'
import linksEn from '../locales/links/en.json'
import linksZh from '../locales/links/zh.json'

export function setEditorLocale(locale: string) {
  if (locale.toLowerCase().startsWith('zh')) setMessages('zh', { ...kitZh, ...workflowsZh, ...linksZh })
  else setMessages('en', { ...kitEn, ...workflowsEn, ...linksEn })
}
