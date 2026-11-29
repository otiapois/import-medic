import type { ReorderForecastInput } from './types';

const velocity = `SKU,Available Stock,Units Sold,Lookback Days,Location
00123,12,28,14,North
00124,12,11,7,North
00125,23,21,14,North
00126,9,0,14,North
`;
const supplier = `SKU,Lead Time Days,Safety Buffer Days,Target Cover Days,Location
00123,21,,,North
00124,3,4,8,North
00125,4,2,9,North
00126,14,7,14,North
`;

export function reorderForecastDemo(): ReorderForecastInput {
  const encoder = new TextEncoder();
  return {
    velocity: { filename: 'sales-velocity.csv', bytes: encoder.encode(velocity) },
    supplier: { filename: 'supplier-lead-time.csv', bytes: encoder.encode(supplier) },
  };
}
