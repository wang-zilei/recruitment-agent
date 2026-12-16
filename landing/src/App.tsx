import { useEffect, useState } from 'react'
import { UniversityLogoWall } from './components/UniversityLogoWall'
import type { WallVariant } from './data/universities'

const showPreviewControls =
  new URLSearchParams(window.location.search).get('preview') !== '0'

/** Landing 子项目首屏预览：用同一套素材切换反白效果与原色预览。 */
export default function App() {
  const [variant, setVariant] = useState<WallVariant>('white')

  useEffect(() => {
    document.documentElement.dataset.wallVariant = variant
    return () => {
      delete document.documentElement.dataset.wallVariant
    }
  }, [variant])

  return (
    <div className={`landing-shell landing-shell--${variant}`}>
      <h1 className="sr-only">Landing Page 合作高校 Logo 墙预览</h1>
      <UniversityLogoWall variant={variant} />
      <p className="sr-only" aria-live="polite">
        {variant === 'white'
          ? '当前显示反白效果，深色背景'
          : '当前显示原色素材，浅色背景'}
      </p>

      {showPreviewControls ? (
        <aside className="preview-dock" aria-label="素材预览控制">
          <div className="preview-dock__copy">
            <span className="preview-dock__eyebrow">LANDING PREVIEW</span>
            <span className="preview-dock__note">演示名单，合作状态待业务确认</span>
          </div>
          <div className="mode-switch" role="group" aria-label="Logo 显示模式">
            <button
              type="button"
              className="mode-switch__button"
              data-mode="white"
              aria-pressed={variant === 'white'}
              onClick={() => setVariant('white')}
            >
              反白效果
            </button>
            <button
              type="button"
              className="mode-switch__button"
              data-mode="original"
              aria-pressed={variant === 'original'}
              onClick={() => setVariant('original')}
            >
              原色素材
            </button>
          </div>
        </aside>
      ) : null}
    </div>
  )
}
