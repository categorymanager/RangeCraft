import React, { useState } from 'react';
import type { AudienceId } from './PublicContentData';

import heroRetailShowcaseImg from '../assets/images/hero_retail_showcase_1795833146177.jpg';
import supermarketProduceImg from '../assets/images/supermarket_produce_aisle_1795331011651.jpg';
import rangeGateEditorialImg from '../assets/images/range_gate_editorial_1795833146894.jpg';
import advisoryStrategyImg from '../assets/images/advisory_strategy_session_1795331011953.jpg';
import warehouseDispatchImg from '../assets/images/warehouse_pallet_dispatch_1795331011441.jpg';

export const PUBLIC_PHOTOS = {
  heroAisle: {
    src: heroRetailShowcaseImg,
    alt: 'Modern supermarket aisle stocked with packaged grocery products and chilled drinks',
  },
  freshProduce: {
    src: supermarketProduceImg,
    alt: 'Australian supermarket fresh produce aisle displaying carrots, apples and seasonal groceries',
  },
  oliveOilAndDrinks: {
    src: rangeGateEditorialImg,
    alt: 'Bottle of olive oil, roasted coffee bag, canned soda and tonic water arranged on pale stone',
  },
  buyerMeeting: {
    src: advisoryStrategyImg,
    alt: 'Retail planning team reviewing a margin waterfall chart and promotional schedule around a meeting table',
  },
  warehouseDispatch: {
    src: warehouseDispatchImg,
    alt: 'Wholesale distribution warehouse aisle with stacked pallets ready for retail dispatch',
  },
} as const;

interface PublicPhotoFrameProps {
  src: string;
  alt: string;
  aspectClass?: string;
  className?: string;
  priority?: boolean;
}

export const PublicPhotoFrame: React.FC<PublicPhotoFrameProps> = ({
  src,
  alt,
  aspectClass = 'aspect-[4/3]',
  className = '',
  priority = false,
}) => {
  const [hasError, setHasError] = useState(false);

  return (
    <div
      className={`w-full overflow-hidden rounded-[24px] border border-[var(--rc-border)] bg-[var(--rc-soft-lilac)] ${aspectClass} ${className}`}
    >
      {hasError ? (
        <div
          role="img"
          aria-label={alt}
          className="w-full h-full flex items-center justify-center p-6 text-center text-base font-bold text-[var(--rc-ink-muted)] bg-[var(--rc-soft-lilac)]"
        >
          <span>{alt}</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          onError={() => setHasError(true)}
          className="w-full h-full object-cover block"
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  );
};

export const OnlineMarginPreview: React.FC<{ className?: string }> = ({ className = '' }) => {
  const rows = [
    { label: 'Full price', price: '$36.00', gst: '$3.27', cost: '$12.40', fees: '$4.10', keep: '$16.23', margin: '49.6%', tone: 'bg-[#f7f4ff]' },
    { label: '20% off', price: '$28.80', gst: '$2.62', cost: '$12.40', fees: '$3.90', keep: '$9.88', margin: '37.7%', tone: 'bg-[#9df0d3]/40' },
    { label: '30% off', price: '$25.20', gst: '$2.29', cost: '$12.40', fees: '$3.80', keep: '$6.71', margin: '29.3%', tone: 'bg-[#ffe58a]/45' },
  ];

  return (
    <div
      aria-label="Sample preview showing illustrative per-unit margin figures for an online store sale"
      className={`rounded-[24px] border border-[#d9ccff] bg-white text-[#1d1440] p-5 sm:p-6 shadow-xs ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#e5dcff]">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#3b1d8f]">
            Per-unit discount check
          </p>
          <p className="text-base font-extrabold text-[#1d1440] mt-0.5">
            Olive oil 750ml · Online store (AUD)
          </p>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#efe9ff] text-[#463a70] border border-[#d9ccff]">
          Sample · estimates
        </span>
      </div>

      <div className="overflow-x-auto mt-4">
        <table className="w-full min-w-[380px] text-left border-collapse">
          <thead>
            <tr className="border-b border-[#d9ccff] text-[12px] font-extrabold text-[#463a70]">
              <th className="py-2 pr-2">Option</th>
              <th className="py-2 px-2 text-right">Price</th>
              <th className="py-2 px-2 text-right">GST</th>
              <th className="py-2 px-2 text-right">Est. fees</th>
              <th className="py-2 pl-2 text-right">You keep</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5dcff] text-[13px]">
            {rows.map((row) => (
              <tr key={row.label} className={row.tone}>
                <td className="py-3 pr-2 font-extrabold text-[#1d1440]">{row.label}</td>
                <td className="py-3 px-2 text-right font-mono font-semibold tabular-nums">{row.price}</td>
                <td className="py-3 px-2 text-right font-mono text-[#463a70] tabular-nums">{row.gst}</td>
                <td className="py-3 px-2 text-right font-mono text-[#463a70] tabular-nums">{row.fees}</td>
                <td className="py-3 pl-2 text-right font-mono font-bold text-[#1d1440] tabular-nums">
                  {row.keep}
                  <span className="block text-[11px] font-semibold text-[#463a70]">{row.margin} ex GST</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 pt-3 border-t border-[#e5dcff] text-xs font-semibold text-[#61558c]">
        Illustrative sample preview only (assumes $12.40 unit cost, 10% GST and estimated payment/packing fees). Enter your own figures inside RangeCraft.
      </p>
    </div>
  );
};

export const CreatorQuarterPreview: React.FC<{ className?: string }> = ({ className = '' }) => {
  const weeks = Array.from({ length: 13 }, (_, i) => i + 1);
  const saleWeeks = new Set([3, 10]);

  return (
    <div
      aria-label="Sample preview showing an illustrative one-product 13-week quarter sale plan"
      className={`rounded-[24px] border border-[#d9ccff] bg-white text-[#1d1440] p-5 sm:p-6 shadow-xs ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#e5dcff]">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#3b1d8f]">
            Free plan · 1 product
          </p>
          <p className="text-base font-extrabold text-[#1d1440] mt-0.5">
            Soy candle 280g · Quarter view
          </p>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#efe9ff] text-[#463a70] border border-[#d9ccff]">
          Sample · illustrative
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#463a70]">
          <span>Weeks 1–13</span>
          <span className="text-[#0f3b2e] bg-[#9df0d3] px-2.5 py-0.5 rounded-full font-extrabold">
            6 clear weeks · Nicely spaced
          </span>
        </div>

        <div className="grid grid-cols-13 gap-1">
          {weeks.map((wk) => {
            const isSale = saleWeeks.has(wk);
            return (
              <div
                key={wk}
                className={`h-10 rounded-lg flex flex-col items-center justify-center font-mono text-[11px] font-bold tabular-nums border ${
                  isSale
                    ? 'bg-[#ff9ec4] text-[#1d1440] border-[#e0528a]'
                    : 'bg-[#f7f4ff] text-[#61558c] border-[#e5dcff]'
                }`}
              >
                <span>{wk}</span>
                {isSale && <span className="text-[9px] leading-none font-sans font-extrabold">15%</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-[#f7f4ff] border border-[#e5dcff] p-3">
          <span className="block text-[11px] font-bold text-[#463a70]">Sale price</span>
          <span className="block font-mono text-base font-bold text-[#1d1440] tabular-nums mt-0.5">$34.00</span>
        </div>
        <div className="rounded-2xl bg-[#f7f4ff] border border-[#e5dcff] p-3">
          <span className="block text-[11px] font-bold text-[#463a70]">Est. costs</span>
          <span className="block font-mono text-base font-bold text-[#1d1440] tabular-nums mt-0.5">$16.50</span>
        </div>
        <div className="rounded-2xl bg-[#9df0d3]/60 border border-[#5fd4ad] p-3">
          <span className="block text-[11px] font-bold text-[#0f3b2e]">You keep</span>
          <span className="block font-mono text-base font-bold text-[#0f3b2e] tabular-nums mt-0.5">$17.50</span>
        </div>
      </div>

      <p className="mt-4 pt-3 border-t border-[#e5dcff] text-xs font-semibold text-[#61558c]">
        Illustrative sample preview only. Replace with your own product price, materials and platform fees.
      </p>
    </div>
  );
};

export const AudienceMedia: React.FC<{ kind: AudienceId; className?: string }> = ({
  kind,
  className = '',
}) => {
  if (kind === 'brands') {
    return (
      <PublicPhotoFrame
        src={PUBLIC_PHOTOS.freshProduce.src}
        alt={PUBLIC_PHOTOS.freshProduce.alt}
        aspectClass="aspect-[4/3]"
        className={className}
      />
    );
  }
  if (kind === 'wholesalers') {
    return (
      <PublicPhotoFrame
        src={PUBLIC_PHOTOS.warehouseDispatch.src}
        alt={PUBLIC_PHOTOS.warehouseDispatch.alt}
        aspectClass="aspect-[4/3]"
        className={className}
      />
    );
  }
  if (kind === 'online') {
    return <OnlineMarginPreview className={className} />;
  }
  return <CreatorQuarterPreview className={className} />;
};
