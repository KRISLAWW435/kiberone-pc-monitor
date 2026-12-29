import { useEffect, useState } from 'react';
import { Laptop } from 'lucide-react';
import { CHASSIS_IMAGES, type ChassisType } from '../types';

interface LaptopImageProps {
  chassisType: ChassisType;
  customSrc?: string;
  code: string;
  className?: string;
}

export function LaptopImage({ chassisType, customSrc, code, className = '' }: LaptopImageProps) {
  const meta = CHASSIS_IMAGES[chassisType] || CHASSIS_IMAGES.dark_office;
  const targetSrc = customSrc || meta.src;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [targetSrc]);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F3F4F6] text-[#64748B] ${className}`}
        aria-label={`Ноутбук ${code}`}
      >
        <Laptop className="w-8 h-8 mb-1 opacity-60" />
        <span className="font-mono text-xs font-medium">{code}</span>
      </div>
    );
  }

  return (
    <img
      src={targetSrc}
      alt={`Ноутбук ${code} (${customSrc ? 'фото ноутбука' : meta.label})`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#F3F4F6] ${className}`}
    />
  );
}
