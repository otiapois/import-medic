import { lazy, Suspense, useId, useLayoutEffect, useState } from 'react';
import { ORDER_PICKLIST_GUIDED_TASK } from '../../../core/ux/guided-tasks';
import { GuidedTaskLink, useGuidedRequest } from '../GuidedExperience';
import InventorySyncPanel from './InventorySyncPanel';

const PurchaseOrderPanel = lazy(() => import('../purchase-order/PurchaseOrderPanel'));
const LandedCostPanel = lazy(() => import('../landed-cost/LandedCostPanel'));
const StockTransferPanel = lazy(() => import('../stock-transfer/StockTransferPanel'));
const ReorderForecastPanel = lazy(() => import('../reorder-forecast/ReorderForecastPanel'));
const OrderPicklistPanel = lazy(() => import('../order-picklist/OrderPicklistPanel'));

type InventoryView = 'update' | 'po' | 'landed-cost' | 'stock-transfer' | 'reorder-forecast' | 'order-picklist';

export default function InventoryWorkflow({ active, characterKeys }: { active: boolean; characterKeys: boolean }) {
  const id = useId();
  const [view, setView] = useState<InventoryView>('update');
  const [plannerVisited, setPlannerVisited] = useState(false);
  const [landedCostVisited, setLandedCostVisited] = useState(false);
  const [stockTransferVisited, setStockTransferVisited] = useState(false);
  const [forecastVisited, setForecastVisited] = useState(false);
  const [picklistVisited, setPicklistVisited] = useState(false);
  const request = useGuidedRequest();

  function selectView(next: InventoryView) {
    if (next === 'po') setPlannerVisited(true);
    if (next === 'landed-cost') setLandedCostVisited(true);
    if (next === 'stock-transfer') setStockTransferVisited(true);
    if (next === 'reorder-forecast') setForecastVisited(true);
    if (next === 'order-picklist') setPicklistVisited(true);
    setView(next);
  }

  useLayoutEffect(() => {
    if (request?.task.mode !== 'inventory-sync') return;
    selectView(request.task.subMode);
  }, [request]);

  return (
    <>
      <div className="price-section inventory-workflow" role="group" aria-label="Inventory workflow" data-view={view}>
        <GuidedTaskLink task={ORDER_PICKLIST_GUIDED_TASK} className="button button-secondary button-small"
          selected={view === 'order-picklist'}>Warehouse Pick List</GuidedTaskLink>
        <button type="button" className="button button-secondary button-small" aria-pressed={view === 'update'}
          aria-controls={`${id}-update`} onClick={() => selectView('update')}>Inventory Update</button>
        <button type="button" className="button button-secondary button-small" aria-pressed={view === 'po'}
          aria-controls={`${id}-po`} onClick={() => selectView('po')}>Reorder PO Pack</button>
        <button type="button" className="button button-secondary button-small" aria-pressed={view === 'landed-cost'}
          aria-controls={`${id}-landed-cost`} onClick={() => selectView('landed-cost')}>Landed Cost Calculator</button>
        <button type="button" className="button button-secondary button-small" aria-pressed={view === 'stock-transfer'}
          aria-controls={`${id}-stock-transfer`} onClick={() => selectView('stock-transfer')}>Stock Transfer</button>
        <button type="button" className="button button-secondary button-small" aria-pressed={view === 'reorder-forecast'}
          aria-controls={`${id}-reorder-forecast`} onClick={() => selectView('reorder-forecast')}>Lead-Time &amp; Safety Stock</button>
      </div>
      <div id={`${id}-update`} hidden={view !== 'update'}>
        <InventorySyncPanel guidedActive={active && view === 'update'} characterKeys={characterKeys} />
      </div>
      <div id={`${id}-po`} hidden={view !== 'po'}>
        {plannerVisited ? (
          <Suspense fallback={<p className="price-section" role="status">Opening Reorder PO Pack…</p>}>
            <PurchaseOrderPanel active={active && view === 'po'} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${id}-landed-cost`} hidden={view !== 'landed-cost'}>
        {landedCostVisited ? (
          <Suspense fallback={<p className="price-section" role="status">Opening Landed Cost Calculator…</p>}>
            <LandedCostPanel active={active && view === 'landed-cost'} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${id}-stock-transfer`} hidden={view !== 'stock-transfer'}>
        {stockTransferVisited ? (
          <Suspense fallback={<p className="price-section" role="status">Opening Stock Transfer…</p>}>
            <StockTransferPanel active={active && view === 'stock-transfer'} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${id}-reorder-forecast`} hidden={view !== 'reorder-forecast'}>
        {forecastVisited ? (
          <Suspense fallback={<p className="price-section" role="status">Opening Lead-Time &amp; Safety Stock…</p>}>
            <ReorderForecastPanel active={active && view === 'reorder-forecast'} />
          </Suspense>
        ) : null}
      </div>
      <div id={`${id}-order-picklist`} hidden={view !== 'order-picklist'}>
        {picklistVisited ? (
          <Suspense fallback={<p className="price-section" role="status">Opening Warehouse Pick List…</p>}>
            <OrderPicklistPanel active={active && view === 'order-picklist'} />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}
