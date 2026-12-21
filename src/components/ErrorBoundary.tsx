import React from 'react';

interface State {
  hasError: boolean;
  message: string;
  detail: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = 'Terjadi kesalahan saat memproses data aplikasi.';
    let detail = error.message;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed.operationType && parsed.path) {
        message = `Akses database ditolak atau gagal pada operasi ${parsed.operationType.toUpperCase()} (${parsed.path}).`;
        detail = parsed.error || error.message;
      }
    } catch {
      // Standard runtime error
    }
    return { hasError: true, message, detail };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-xl p-8 space-y-4">
            <h1 className="font-display text-xl font-bold text-stone-900">Kendala Sinkronisasi Sistem</h1>
            <p className="text-sm text-stone-600 leading-relaxed">{this.state.message}</p>
            <div className="p-3 bg-stone-50 border border-stone-200 rounded-lg font-mono text-xs text-stone-700 break-words">
              {this.state.detail}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 text-sm font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 transition-colors"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
