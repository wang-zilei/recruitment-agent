/** 文件作用：网页端模块，负责资料工作台、任务记录、候选审核和插件连接。 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
