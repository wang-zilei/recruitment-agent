import { Fragment, type CSSProperties } from 'react'
import { universities, type WallVariant } from '../data/universities'

type UniversityLogoWallProps = {
  variant: WallVariant
  title?: string
  className?: string
}

type LogoItemStyle = CSSProperties & {
  '--logo-index': number
}

/** 可复用的合作高校 Logo 墙，后续可原样嵌入正式 Landing Page。 */
export function UniversityLogoWall({
  variant,
  title = '全国合作高校名单',
  className = '',
}: UniversityLogoWallProps) {
  return (
    <section
      className={`logo-wall logo-wall--${variant} ${className}`.trim()}
      data-variant={variant}
      aria-labelledby="university-wall-title"
    >
      <div className="logo-wall__inner">
        <h2 id="university-wall-title" className="logo-wall__title">
          {title}
        </h2>

        <ul className="logo-wall__list" aria-label="高校校徽列表">
          {universities.map((school, index) => {
            const isLast = index === universities.length - 1
            const src = variant === 'white' ? school.whiteUrl : school.originalUrl

            return (
              <Fragment key={school.id}>
                {index === 10 ? (
                  <li className="logo-wall__spacer" aria-hidden="true" />
                ) : null}
                <li
                  className={`logo-wall__item${isLast ? ' logo-wall__item--last' : ''}`}
                  style={{ '--logo-index': index } as LogoItemStyle}
                >
                  <img
                    className="logo-wall__logo"
                    src={src}
                    width={Math.round(school.width)}
                    height={Math.round(school.height)}
                    alt={`${school.nameZh}校徽${variant === 'original' ? '（原色）' : ''}`}
                    title={`${school.nameZh} · ${school.nameEn}`}
                    loading="eager"
                    decoding="async"
                    draggable={false}
                  />
                </li>
                {isLast ? (
                  <li className="logo-wall__spacer" aria-hidden="true" />
                ) : null}
              </Fragment>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
