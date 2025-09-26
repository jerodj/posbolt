
import React, { useState, useEffect } from 'react';
import { useERPStore } from '../../../../store/erpStore';
import { usePOSStore } from '../../../../store/posStore';
import { invalidateInventoryCaches } from '../../../../lib/cache';
import {
  Package,
  Plus,
  CheckCircle,
  X,
  Clock,
  Search,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Settings,
  FileText,
  Save,
  RefreshCw
} from 'lucide-react';
import { format, addHours } from 'date-fns';
import toast from 'react-hot-toast';

const adjustmentTypeConfig = {
  increase: { color: 'bg-green-100 text-green-800', icon: TrendingUp, label: 'Increase' },
  decrease: { color: 'bg-red-100 text-red-800', icon: TrendingDown, label: 'Decrease' },
  restock: { color: 'bg-blue-100 text-blue-800', icon: Package, label: 'Restock' },
  waste: { color: 'bg-orange-100 text-orange-800', icon: AlertTriangle, label: 'Waste' },
  transfer: { color: 'bg-purple-100 text-purple-800', icon: Settings, label: 'Transfer' }
};

const statusConfig = {
  pending: { color: 'bg-yellow-100 text-yellow-800', icon: Clock, label: 'Pending Approval' },
  approved: { color: 'bg-green-100 text-green-800', icon: CheckCircle, label: 'Approved' },
  rejected: { color: 'bg-red-100 text-red-800', icon: X, label: 'Rejected' }
};

export default function InventoryAdjustments() {
  const {
    inventoryAdjustments,
    inventoryItems,
    loading,
    error,
    fetchInventoryAdjustments,
    fetchInventoryItems,
    createInventoryAdjustment,
    approveInventoryAdjustment,
    rejectInventoryAdjustment,
    clearError
  } = useERPStore();
  const { currentUser, businessSettings } = usePOSStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [showAdjustmentForm, setShowAdjustmentForm] = useState(false);
  const [expandedRows, setExpandedRows] = useState<string[]>([]);
  const [isItemsLoading, setIsItemsLoading] = useState(true);

  const [adjustmentForm, setAdjustmentForm] = useState({
    inventory_item_id: '',
    adjustment_type: 'increase',
    adjustment_quantity: '',
    reason: '',
    notes: ''
  });

  useEffect(() => {
    const loadData = async () => {
      setIsItemsLoading(true);
      try {
        await Promise.all([
          fetchInventoryAdjustments(),
          fetchInventoryItems()
        ]);
      } catch (error) {
        console.error('Failed to load inventory data:', error);
        toast.error('Failed to load data');
      } finally {
        setIsItemsLoading(false);
      }
    };
    loadData();
  }, [fetchInventoryAdjustments, fetchInventoryItems]);

  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!adjustmentForm.inventory_item_id || !adjustmentForm.adjustment_quantity || !adjustmentForm.reason) {
      toast.error('Please fill in all required fields');
      return;
    }

    const quantity = parseInt(adjustmentForm.adjustment_quantity);
    if (isNaN(quantity) || quantity <= 0) {
      toast.error('Please enter a valid quantity');
      return;
    }

    const inventoryItem = inventoryItems.find(item => item.id === adjustmentForm.inventory_item_id);
    if (!inventoryItem) {
      toast.error('Selected inventory item not found');
      return;
    }

    try {
      const adjustmentData = {
        inventory_item_id: adjustmentForm.inventory_item_id,
        adjustment_type: adjustmentForm.adjustment_type,
        quantity_before: inventoryItem.current_stock,
        quantity_after: adjustmentForm.adjustment_type === 'increase' 
          ? inventoryItem.current_stock + quantity
          : inventoryItem.current_stock - quantity,
        adjustment_quantity: quantity,
        quantity: quantity,
        reason: adjustmentForm.reason,
        reference_type: 'manual',
        reference_id: null,
        created_by: currentUser?.id || 'system',
        created_by_name: currentUser?.full_name || 'System',
        approved_by: null,
        approved_by_name: null,
        approved_at: null,
        status: 'pending',
        notes: adjustmentForm.notes || null,
        item_name: inventoryItem.item_name
      };

      await createInventoryAdjustment(adjustmentData);
      setShowAdjustmentForm(false);
      resetForm();
      
      // Invalidate all inventory-related caches
      invalidateInventoryCaches();
      
      // Trigger global inventory update event
      window.dispatchEvent(new CustomEvent('inventoryUpdated'));
      localStorage.setItem('inventory_updated', Date.now().toString());
      
      toast.success('Inventory adjustment created and pending approval!');
    } catch (error) {
      toast.error('Failed to create adjustment');
    }
  };

  const handleApproveAdjustment = async (adjustmentId: string) => {
    if (!currentUser?.id) {
      toast.error('User not authenticated');
      return;
    }
    
    if (!['admin', 'manager'].includes(currentUser?.role || '')) {
      toast.error('Only admins and managers can approve adjustments');
      return;
    }

    try {
      await approveInventoryAdjustment(adjustmentId, currentUser.id);
      
      // Invalidate all inventory-related caches
      invalidateInventoryCaches();
      
      // Trigger global inventory update event
      window.dispatchEvent(new CustomEvent('inventoryUpdated'));
      localStorage.setItem('inventory_updated', Date.now().toString());
      
      toast.success('Inventory adjustment approved!');
    } catch (error) {
      toast.error('Failed to approve adjustment');
    }
  };

  const handleRejectAdjustment = async (adjustmentId: string) => {
    if (!currentUser?.id) {
      toast.error('User not authenticated');
      return;
    }
    
    if (!['admin', 'manager'].includes(currentUser?.role || '')) {
      toast.error('Only admins and managers can reject adjustments');
      return;
    }

    const reason = prompt('Enter rejection reason:');
    if (!reason) {
      toast.error('Rejection reason is required');
      return;
    }

    try {
      await rejectInventoryAdjustment(adjustmentId, currentUser.id, reason);
      
      // Invalidate all inventory-related caches
      invalidateInventoryCaches();
      
      // Trigger global inventory update event
      window.dispatchEvent(new CustomEvent('inventoryUpdated'));
      localStorage.setItem('inventory_updated', Date.now().toString());
      
      toast.success('Inventory adjustment rejected!');
    } catch (error) {
      toast.error('Failed to reject adjustment');
    }
  };

  const resetForm = () => {
    setAdjustmentForm({
      inventory_item_id: '',
      adjustment_type: 'increase',
      adjustment_quantity: '',
      reason: '',
      notes: ''
    });
  };

  const toggleRowExpansion = (adjustmentId: string) => {
    setExpandedRows(prev =>
      prev.includes(adjustmentId) 
        ? prev.filter(id => id !== adjustmentId) 
        : [...prev, adjustmentId]
    );
  };

  const filteredAdjustments = inventoryAdjustments.filter(adjustment => {
    const matchesSearch = 
      (adjustment.inventory_item?.item_name || adjustment.item_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      adjustment.reason.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (adjustment.created_by_name || '').toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || adjustment.status === statusFilter;
    const matchesType = typeFilter === 'all' || adjustment.adjustment_type === typeFilter;
    
    return matchesSearch && matchesStatus && matchesType;
  });

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: businessSettings?.currency || 'UGX',
      minimumFractionDigits: 0,
    }).format(value || 0);
  };

  const formatDateEAT = (date: string) => {
    const utcDate = new Date(date);
    const eatDate = addHours(utcDate, 3);
    return format(eatDate, 'MMM dd, yyyy HH:mm');
  };

  if (loading && inventoryAdjustments.length === 0) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-purple-500 mx-auto mb-6"></div>
          <p className="text-xl font-semibold text-gray-700">Loading Inventory Adjustments...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-6" />
          <h2 className="text-2xl font-bold text-red-800 mb-4">Failed to Load Adjustments</h2>
          <p className="text-red-600 mb-6">{error}</p>
          <button
            onClick={() => {
              clearError();
              fetchInventoryAdjustments();
              fetchInventoryItems();
            }}
            className="px-6 py-3 bg-red-600 text-white rounded-xl hover:bg-red-700 flex items-center mx-auto"
          >
            <RefreshCw className="w-5 h-5 mr-2" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-orange-600 via-red-600 to-pink-600 rounded-3xl p-8 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="bg-white/20 backdrop-blur-sm p-4 rounded-2xl">
              <Settings className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold mb-2">Inventory Adjustments</h1>
              <p className="text-orange-100">Manage stock level adjustments and approvals</p>
            </div>
          </div>
          <button
            onClick={() => setShowAdjustmentForm(true)}
            className="px-6 py-3 bg-white/20 backdrop-blur-sm hover:bg-white/30 text-white rounded-xl font-bold transition-all transform hover:scale-105 flex items-center shadow-lg border border-white/30"
          >
            <Plus className="w-5 h-5 mr-2" />
            New Adjustment
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search adjustments..."
              className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
          >
            <option value="all">All Status</option>
            {Object.entries(statusConfig).map(([status, config]) => (
              <option key={status} value={status}>{config.label}</option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
          >
            <option value="all">All Types</option>
            {Object.entries(adjustmentTypeConfig).map(([type, config]) => (
              <option key={type} value={type}>{config.label}</option>
            ))}
          </select>

          <div className="text-center">
            <div className="text-2xl font-bold text-gray-900">{filteredAdjustments.length}</div>
            <div className="text-sm text-gray-500">Adjustments</div>
          </div>
        </div>
      </div>

      {/* Adjustments Table */}
      <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
        {filteredAdjustments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Item</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Type</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Quantity</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Before/After</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Reason</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Created By</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Status</th>
                  <th className="px-6 py-4 text-left text-sm font-bold text-gray-900">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredAdjustments.map(adjustment => {
                  const typeInfo = adjustmentTypeConfig[adjustment.adjustment_type] || adjustmentTypeConfig.increase;
                  const statusInfo = statusConfig[adjustment.status] || statusConfig.pending;
                  const TypeIcon = typeInfo.icon;
                  const StatusIcon = statusInfo.icon;
                  const isExpanded = expandedRows.includes(adjustment.id);

                  return (
                    <React.Fragment key={adjustment.id}>
                      <tr className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center space-x-3">
                            <div className="bg-blue-100 p-2 rounded-lg">
                              <Package className="w-4 h-4 text-blue-600" />
                            </div>
                            <div>
                              <p className="font-semibold text-gray-900">
                                {adjustment.inventory_item?.item_name || adjustment.item_name || 'Unknown Item'}
                              </p>
                              <p className="text-sm text-gray-500">
                                No description available
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded-full text-sm font-semibold flex items-center w-fit ${typeInfo.color}`}>
                            <TypeIcon className="w-4 h-4 mr-1" />
                            {typeInfo.label}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`font-bold text-lg ${
                            adjustment.adjustment_type === 'increase' ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {adjustment.adjustment_type === 'increase' ? '+' : '-'}{adjustment.quantity || 0}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm">
                            <span className="text-gray-600">Before: </span>
                            <span className="font-semibold">{adjustment.quantity_before || 0}</span>
                            <span className="text-gray-400 mx-2">→</span>
                            <span className="text-gray-600">After: </span>
                            <span className="font-semibold">{adjustment.quantity_after || 0}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-gray-600">{adjustment.reason}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div>
                            <p className="font-semibold text-gray-900">{adjustment.created_by_name || 'System'}</p>
                            <p className="text-sm text-gray-500">
                              {formatDateEAT(adjustment.created_at)}
                            </p>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded-full text-sm font-semibold flex items-center w-fit ${statusInfo.color}`}>
                            <StatusIcon className="w-4 h-4 mr-1" />
                            {statusInfo.label}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex space-x-2">
                            {adjustment.status === 'pending' && ['admin', 'manager'].includes(currentUser?.role || '') && (
                              <>
                                <button
                                  onClick={() => handleApproveAdjustment(adjustment.id)}
                                  className="p-2 text-green-600 hover:bg-green-100 rounded-lg transition-all"
                                  title="Approve Adjustment"
                                >
                                  <CheckCircle className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleRejectAdjustment(adjustment.id)}
                                  className="p-2 text-red-600 hover:bg-red-100 rounded-lg transition-all"
                                  title="Reject Adjustment"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => toggleRowExpansion(adjustment.id)}
                              className="p-2 text-blue-600 hover:bg-blue-100 rounded-lg transition-all"
                              title="View Details"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={8} className="px-6 py-4 bg-gray-50">
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-3">
                                  <h4 className="font-bold text-gray-900">Adjustment Details</h4>
                                  <div className="space-y-2 text-sm">
                                    <div className="flex justify-between">
                                      <span className="text-gray-600">Reference Type:</span>
                                      <span className="font-semibold capitalize">{adjustment.reference_type || 'N/A'}</span>
                                    </div>
                                    {adjustment.reference_id && (
                                      <div className="flex justify-between">
                                        <span className="text-gray-600">Reference ID:</span>
                                        <span className="font-mono text-sm bg-gray-100 px-2 py-1 rounded">
                                          {adjustment.reference_id}
                                        </span>
                                      </div>
                                    )}
                                    {adjustment.notes && (
                                      <div>
                                        <span className="text-gray-600">Notes:</span>
                                        <p className="mt-1 p-2 bg-blue-50 border border-blue-200 rounded text-blue-800">
                                          {adjustment.notes}
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {adjustment.approved_by_name && (
                                  <div className="space-y-3">
                                    <h4 className="font-bold text-gray-900">Approval Details</h4>
                                    <div className="space-y-2 text-sm">
                                      <div className="flex justify-between">
                                        <span className="text-gray-600">Approved By:</span>
                                        <span className="font-semibold">{adjustment.approved_by_name}</span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span className="text-gray-600">Approved At:</span>
                                        <span className="font-semibold">
                                          {adjustment.approved_at 
                                            ? formatDateEAT(adjustment.approved_at)
                                            : 'N/A'
                                          }
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-16">
            <Settings className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-xl font-bold text-gray-500 mb-2">No inventory adjustments</h3>
            <p className="text-gray-400 mb-6">
              {inventoryAdjustments.length === 0 
                ? 'Inventory adjustments will appear here'
                : 'No adjustments match your current filters'
              }
            </p>
            <button
              onClick={() => setShowAdjustmentForm(true)}
              className="px-6 py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl hover:from-orange-600 hover:to-red-600 font-bold transition-all transform hover:scale-105 flex items-center mx-auto"
            >
              <Plus className="w-5 h-5 mr-2" />
              Create First Adjustment
            </button>
          </div>
        )}
      </div>

      {/* Adjustment Form Modal */}
      {showAdjustmentForm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="p-6 bg-gradient-to-r from-orange-600 to-red-600 text-white">
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-bold flex items-center">
                  <Settings className="w-6 h-6 mr-3" />
                  Create Inventory Adjustment
                </h3>
                <button
                  onClick={() => {
                    setShowAdjustmentForm(false);
                    resetForm();
                  }}
                  className="p-2 text-white/80 hover:text-white hover:bg-white/20 rounded-xl transition-all"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateAdjustment} className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Inventory Item <span className="text-red-500">*</span>
                  </label>
                  {isItemsLoading ? (
                    <div className="flex items-center justify-center h-12">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500"></div>
                    </div>
                  ) : inventoryItems.length === 0 ? (
                    <p className="text-red-600">No inventory items available. Please create items first.</p>
                  ) : (
                    <select
                      value={adjustmentForm.inventory_item_id}
                      onChange={(e) => setAdjustmentForm({ ...adjustmentForm, inventory_item_id: e.target.value })}
                      className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      required
                    >
                      <option value="" disabled>Select Item</option>
                      {inventoryItems.map(item => (
                        <option key={item.id} value={item.id}>
                          {item.item_name || 'Unnamed Item'} (Current: {item.current_stock || 0})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Adjustment Type <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={adjustmentForm.adjustment_type}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, adjustment_type: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    required
                  >
                    {Object.entries(adjustmentTypeConfig).map(([type, config]) => (
                      <option key={type} value={type}>{config.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Adjustment Quantity <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={adjustmentForm.adjustment_quantity}
                  onChange={(e) => setAdjustmentForm({ ...adjustmentForm, adjustment_quantity: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  placeholder="Enter quantity to adjust"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Reason <span className="text-red-500">*</span>
                </label>
                <select
                  value={adjustmentForm.reason}
                  onChange={(e) => setAdjustmentForm({ ...adjustmentForm, reason: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  required
                >
                  <option value="" disabled>Select Reason</option>
                  <option value="Stock count correction">Stock count correction</option>
                  <option value="Damaged goods">Damaged goods</option>
                  <option value="Expired items">Expired items</option>
                  <option value="Theft/Loss">Theft/Loss</option>
                  <option value="Supplier return">Supplier return</option>
                  <option value="Transfer between locations">Transfer between locations</option>
                  <option value="Promotional giveaway">Promotional giveaway</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Additional Notes</label>
                <textarea
                  value={adjustmentForm.notes}
                  onChange={(e) => setAdjustmentForm({ ...adjustmentForm, notes: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
                  rows={3}
                  placeholder="Optional additional notes..."
                />
              </div>

              {/* Preview */}
              {adjustmentForm.inventory_item_id && adjustmentForm.adjustment_quantity && !isItemsLoading && (
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                  <h4 className="font-bold text-blue-900 mb-3">Adjustment Preview</h4>
                  {(() => {
                    const item = inventoryItems.find(i => i.id === adjustmentForm.inventory_item_id);
                    const quantity = parseInt(adjustmentForm.adjustment_quantity);
                    if (!item || isNaN(quantity)) return <p className="text-red-600">Invalid item or quantity</p>;

                    const newStock = adjustmentForm.adjustment_type === 'increase' 
                      ? item.current_stock + quantity
                      : item.current_stock - quantity;

                    return (
                      <div className="grid grid-cols-3 gap-4 text-sm">
                        <div className="text-center">
                          <p className="text-blue-600 font-semibold">Current Stock</p>
                          <p className="text-2xl font-bold text-gray-900">{item.current_stock}</p>
                        </div>
                        <div className="text-center">
                          <p className="text-blue-600 font-semibold">Adjustment</p>
                          <p className={`text-2xl font-bold ${
                            adjustmentForm.adjustment_type === 'increase' ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {adjustmentForm.adjustment_type === 'increase' ? '+' : '-'}{quantity}
                          </p>
                        </div>
                        <div className="text-center">
                          <p className="text-blue-600 font-semibold">New Stock</p>
                          <p className={`text-2xl font-bold ${newStock < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                            {newStock}
                          </p>
                          {newStock < 0 && (
                            <p className="text-red-500 text-xs mt-1">⚠️ Negative stock!</p>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="flex space-x-4 pt-6 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdjustmentForm(false);
                    resetForm();
                  }}
                  className="flex-1 px-6 py-3 border border-gray-300 rounded-xl text-gray-700 hover:bg-gray-50 font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || isItemsLoading || inventoryItems.length === 0}
                  className="flex-1 px-6 py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl hover:from-orange-600 hover:to-red-600 disabled:opacity-50 font-bold transition-all transform hover:scale-105 flex items-center justify-center"
                >
                  {loading ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
                  ) : (
                    <Save className="w-5 h-5 mr-2" />
                  )}
                  {loading ? 'Creating...' : 'Create Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
