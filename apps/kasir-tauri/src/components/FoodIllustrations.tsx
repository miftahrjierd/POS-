import React from "react";

interface FoodIllustrationProps {
  name: string;
}

export const FoodIllustration: React.FC<FoodIllustrationProps> = ({ name }) => {
  const lower = name.toLowerCase();

  if (lower.includes("siomay")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <ellipse cx="18" cy="21" rx="13" ry="10" fill="#F3DFC1" stroke="#C69D6B" strokeWidth="1.5" />
        <path d="M9 18C11 12 25 12 27 18C23 21 13 21 9 18Z" fill="#B86A28" />
        <circle cx="16" cy="15" r="2.2" fill="#E59A4B" />
      </svg>
    );
  }

  if (lower.includes("tahu") && lower.includes("coklat")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <rect x="6" y="8" width="24" height="20" rx="5" fill="#C9833A" stroke="#9B5D1F" strokeWidth="1.5" />
        <ellipse cx="18" cy="18" rx="7" ry="5" fill="#F2DFC6" />
      </svg>
    );
  }

  if (lower.includes("tahu")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <rect x="6" y="8" width="24" height="20" rx="5" fill="#FFFDF8" stroke="#D1C6B4" strokeWidth="1.5" />
        <ellipse cx="18" cy="18" rx="7.5" ry="5" fill="#E8D1B5" />
      </svg>
    );
  }

  if (lower.includes("kentang")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <ellipse cx="18" cy="18" rx="13" ry="10" fill="#D9A75A" stroke="#A87832" strokeWidth="1.5" />
        <ellipse cx="18" cy="18" rx="9" ry="6.5" fill="#F7E3A8" />
      </svg>
    );
  }

  if (lower.includes("kol")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <rect x="5" y="10" width="26" height="16" rx="8" fill="#8CC470" stroke="#5F9646" strokeWidth="1.5" />
        <rect x="10" y="14" width="16" height="8" rx="4" fill="#C8E6B3" />
      </svg>
    );
  }

  if (lower.includes("telur")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <ellipse cx="18" cy="18" rx="10.5" ry="13" fill="#FFFFFF" stroke="#D1DAE6" strokeWidth="1.5" />
        <circle cx="18" cy="20" r="5.8" fill="#F5B800" />
      </svg>
    );
  }

  if (lower.includes("pare")) {
    return (
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
        <ellipse cx="18" cy="18" rx="12" ry="9.5" fill="#4C9A4A" stroke="#367534" strokeWidth="1.5" />
        <ellipse cx="18" cy="18" rx="6.5" ry="5" fill="#F2DFC6" />
      </svg>
    );
  }

  // Clean generic dish fallback for any future menu item
  return (
    <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
      <circle cx="18" cy="18" r="12" fill="#E9EFF7" stroke="#B6C6DC" strokeWidth="1.5" />
      <circle cx="18" cy="18" r="6" fill="#0F5AD1" opacity="0.22" />
    </svg>
  );
};
