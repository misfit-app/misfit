import type { Garment } from '@/lib/styling';
export function GarmentIllustration({ item, className = '' }: { item: Garment; className?: string }) {
  const kind = item.silhouette;
  const colour = ['terracotta', 'sage', 'cream', 'graphite', 'blue', 'wine', 'camel', 'blush', 'white', 'black', 'navy', 'pink', 'green'].includes(item.colour.toLowerCase()) ? item.colour.toLowerCase() : 'cream';
  return <svg viewBox="0 0 160 190" className={`garment-art fabric-${colour} ${className}`} role="img" aria-label={item.name}>
    <defs><pattern id={`stripe-${item.id}`} width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 4h8" className="fabric-seam" /></pattern></defs>
    <g className="garment-shape" strokeLinejoin="round" strokeWidth="1.8">
      {item.category === 'bottom' ? /skirt/.test(kind) ? <><path d="M51 29h58l25 131H27z"/><path d="M52 38h55M66 45l-7 102M93 45l9 102" className="fabric-seam"/></> : <><path d="M45 25h70l-1 136-28 4-6-98-7 98-28-4z"/><path d="M46 39h67M80 39v28M51 45q17 1 17-8M109 45q-17 1-17-8" className="fabric-seam"/><path d="M51 155h20M87 155h20" className="fabric-seam"/></>
        : item.category === 'shoe' ? <><path d="M22 93l16-32 29 6 18 27 42 14q16 7 9 22H20q-9-15 2-37z"/><path d="M20 123h116M69 94l16-6M64 87l15-6M58 80l14-5M27 97l21 10" className="fabric-seam"/><path d="M38 61l7 24 20-2" className="fabric-seam"/></>
        : item.category === 'accessory' ? /scarf/.test(kind) ? <><path d="M48 29l41 5 12 124-29 5-6-99-14 95-25-5z"/><path d="M74 40l13 110M37 139l17 3" className="fabric-seam"/></> : <><path d="M42 76h76l12 73H30z"/><path d="M57 77V55q23-33 46 0v22" fill="none"/><path d="M67 110h26v17H67z" className="fabric-seam"/></>
        : item.category === 'standalone' ? <><path d="M60 23l20 10 20-10 12 39-11 18 33 87H26l33-87-11-18z"/><path d="M59 81h42M60 24q20 38 40 0M64 100l-16 51M93 100l17 51" className="fabric-seam"/></>
        : /blazer|jacket|coat|cardigan/.test(kind) ? <><path d="M55 29l25-10 25 10 24 19 11 74-22 5-12-52 7 88H47l7-88-12 52-22-5 11-74z"/><path d="M65 25L54 60l20 13-13 25 19-32 19 32-13-25 20-13-11-35M80 66v97M53 120h18M90 120h18" className="fabric-seam"/><circle cx="84" cy="107" r="2" className="fabric-seam"/></>
        : <><path d="M53 30l27 11 27-11 32 29-18 28-16-11 6 82H49l6-82-16 11-18-28z"/><path d="M65 35q15 25 30 0M53 147h54" className="fabric-seam"/>{item.pattern === 'striped' && <path d="M57 71h46M55 85h50M54 99h52M53 113h54M52 127h56" className="fabric-seam"/>}</>}
    </g>
  </svg>;
}