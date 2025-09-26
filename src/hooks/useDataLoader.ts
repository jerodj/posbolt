import { useState, useEffect, useCallback } from 'react';
import { usePOSStore } from '../store/posStore';
import { performanceMonitor } from '../pages/pos/utils/performance';
import { invalidateInventoryCaches } from '../lib/cache';

interface UseDataLoaderOptions {
  modules: string[];
  autoLoad?: boolean;
  dependencies?: any[];
}

export function useDataLoader({ modules, autoLoad = true, dependencies = [] }: UseDataLoaderOptions) {
  const { dataLoaded, fetchDataLazy } = usePOSStore();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastInventoryUpdate, setLastInventoryUpdate] = useState(0);

  // Listen for inventory updates
  useEffect(() => {
    const handleInventoryUpdate = () => {
      console.log('Inventory update detected in useDataLoader');
      setLastInventoryUpdate(Date.now());
      
      // If we're loading menu-related modules, force refresh
      if (modules.some(m => ['menuItems', 'categories'].includes(m))) {
        loadData(true);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'inventory_updated') {
        handleInventoryUpdate();
      }
    };

    window.addEventListener('inventoryUpdated', handleInventoryUpdate);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('inventoryUpdated', handleInventoryUpdate);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [modules]);
  const loadData = useCallback(async (forceRefresh = false) => {
    const modulesToLoad = modules.filter(module => !dataLoaded[module]);
    
    if (modulesToLoad.length === 0 && !forceRefresh) {
      return; // All modules already loaded
    }

    const loadModules = forceRefresh ? modules : modulesToLoad;
    performanceMonitor.start(`load-${loadModules.join('-')}`);
    setIsLoading(true);
    setError(null);
    
    try {
      // Invalidate caches if force refresh and dealing with inventory-related modules
      if (forceRefresh && modules.some(m => ['menuItems', 'categories'].includes(m))) {
        invalidateInventoryCaches();
      }
      
      await fetchDataLazy(loadModules);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load data';
      setError(errorMessage);
      console.error('Data loading error:', err);
    } finally {
      setIsLoading(false);
      performanceMonitor.end(`load-${loadModules.join('-')}`);
    }
  }, [modules, dataLoaded, fetchDataLazy, lastInventoryUpdate]);

  useEffect(() => {
    if (autoLoad) {
      loadData();
    }
  }, [autoLoad, loadData, lastInventoryUpdate, ...dependencies]);

  const isDataReady = modules.every(module => dataLoaded[module]);

  return {
    isLoading,
    error,
    isDataReady,
    loadData,
    retry: () => loadData(true)
  };
}

export function useViewDataLoader(viewName: string) {
  const viewDataMap = {
    menu: ['menuItems', 'categories'],
    tables: ['tables', 'orders'],
    orders: ['orders'],
    kitchen: ['orders'],
    dashboard: ['menuItems', 'categories', 'tables', 'orders'],
    admin: [] // Admin loads data on demand
  };

  return useDataLoader({
    modules: viewDataMap[viewName] || [],
    autoLoad: true
  });
}