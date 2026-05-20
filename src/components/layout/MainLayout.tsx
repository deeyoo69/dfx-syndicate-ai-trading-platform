import { useState, type ReactNode } from 'react';
import Sidebar from './Sidebar';
import TopNav from './TopNav';

type MainLayoutProps = {
  activePage: string;
  onPageChange: (page: string) => void;
  feedStatus: 'connected' | 'fallback' | 'offline';
  mt5Status: boolean;
  time: string;
  isAdmin?: boolean;
  profile?: any;
  onOpenProfile?: () => void;
  children: ReactNode;
};

export default function MainLayout({
  activePage,
  onPageChange,
  feedStatus,
  mt5Status,
  time,
  isAdmin,
  profile,
  onOpenProfile,
  children
}: MainLayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handlePageChange = (page: string) => {
    onPageChange(page);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-text-primary lg:flex">
      <Sidebar
        activePage={activePage}
        onPageChange={handlePageChange}
        isAdmin={isAdmin}
        isOpen={mobileNavOpen}
        onOpen={() => setMobileNavOpen(true)}
        onClose={() => setMobileNavOpen(false)}
      />
      
      <div className="flex min-w-0 flex-1 flex-col lg:ml-64">
        <TopNav 
          feedStatus={feedStatus} 
          mt5Status={mt5Status} 
          time={time} 
          profile={profile}
          onOpenProfile={onOpenProfile}
          onOpenMenu={() => setMobileNavOpen(true)}
        />
        
        <main className="flex-1 overflow-x-hidden px-3 py-4 pb-24 sm:px-4 lg:p-6">
          <div className="mx-auto w-full max-w-[1600px]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
