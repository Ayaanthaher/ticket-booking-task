import React, { useState } from 'react';
import { Code, Folder } from 'lucide-react';

const FrontendGuide = () => {
  const [activeTab, setActiveTab] = useState('structure');

  const files = {
    structure: {
      title: "Project Structure",
      content: `
ticket-booking-frontend/
├── src/
│   ├── components/
│   │   ├── admin/
│   │   │   ├── CreateShow.tsx
│   │   │   └── ShowList.tsx
│   │   ├── user/
│   │   │   ├── AvailableShows.tsx
│   │   │   └── BookingPage.tsx
│   │   ├── common/
│   │   │   ├── Navbar.tsx
│   │   │   └── ErrorMessage.tsx
│   │   └── SeatGrid.tsx
│   ├── context/
│   │   ├── AuthContext.tsx
│   │   └── ShowContext.tsx
│   ├── services/
│   │   └── api.ts
│   ├── types/
│   │   └── index.ts
│   ├── pages/
│   │   ├── AdminDashboard.tsx
│   │   ├── HomePage.tsx
│   │   └── BookingPage.tsx
│   ├── App.tsx
│   └── main.tsx
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
      `
    },
    packageJson: {
      title: "package.json",
      content: `{
  "name": "ticket-booking-frontend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-router-dom": "^6.20.0",
    "axios": "^1.6.2"
  },
  "devDependencies": {
    "@types/react": "^18.2.43",
    "@types/react-dom": "^18.2.17",
    "@vitejs/plugin-react": "^4.2.1",
    "typescript": "^5.3.3",
    "vite": "^5.0.8"
  }
}`
    },
    types: {
      title: "types/index.ts",
      content: `export interface Show {
  id: number;
  name: string;
  start_time: string;
  total_seats: number;
  available_seats: number;
  created_at: string;
}

export interface Booking {
  id: number;
  show_id: number;
  user_name: string;
  seats_booked: number;
  status: 'PENDING' | 'CONFIRMED' | 'FAILED';
  created_at: string;
  updated_at: string;
}

export interface BookingRequest {
  showId: number;
  userName: string;
  seatsRequested: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: Array<{ msg: string }>;
}`
    },
    api: {
      title: "services/api.ts",
      content: `import axios from 'axios';
import { Show, Booking, BookingRequest, ApiResponse } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Admin APIs
export const createShow = async (data: {
  name: string;
  startTime: string;
  totalSeats: number;
}): Promise<ApiResponse<Show>> => {
  const response = await api.post('/admin/shows', data);
  return response.data;
};

export const getAllShows = async (): Promise<ApiResponse<Show[]>> => {
  const response = await api.get('/admin/shows');
  return response.data;
};

// User APIs
export const getAvailableShows = async (): Promise<ApiResponse<Show[]>> => {
  const response = await api.get('/user/shows');
  return response.data;
};

export const bookSeats = async (data: BookingRequest): Promise<ApiResponse<Booking>> => {
  const response = await api.post('/user/bookings', data);
  return response.data;
};

export const getBookingsByShow = async (showId: number): Promise<ApiResponse<Booking[]>> => {
  const response = await api.get(\`/user/bookings/\${showId}\`);
  return response.data;
};

export default api;`
    },
    authContext: {
      title: "context/AuthContext.tsx",
      content: `import React, { createContext, useContext, useState, ReactNode } from 'react';

interface AuthContextType {
  isAdmin: boolean;
  toggleRole: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isAdmin, setIsAdmin] = useState(false);

  const toggleRole = () => {
    setIsAdmin(prev => !prev);
  };

  return (
    <AuthContext.Provider value={{ isAdmin, toggleRole }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};`
    },
    showContext: {
      title: "context/ShowContext.tsx",
      content: `import React, { createContext, useContext, useState, ReactNode, useCallback } from 'react';
import { Show } from '../types';
import { getAllShows, getAvailableShows } from '../services/api';

interface ShowContextType {
  shows: Show[];
  loading: boolean;
  error: string | null;
  fetchShows: (adminView?: boolean) => Promise<void>;
  refreshShows: () => Promise<void>;
}

const ShowContext = createContext<ShowContextType | undefined>(undefined);

export const ShowProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [shows, setShows] = useState<Show[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetchType, setLastFetchType] = useState<'admin' | 'user'>('user');

  const fetchShows = useCallback(async (adminView = false) => {
    setLoading(true);
    setError(null);
    try {
      const response = adminView ? await getAllShows() : await getAvailableShows();
      setShows(response.data || []);
      setLastFetchType(adminView ? 'admin' : 'user');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to fetch shows');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshShows = useCallback(async () => {
    await fetchShows(lastFetchType === 'admin');
  }, [fetchShows, lastFetchType]);

  return (
    <ShowContext.Provider value={{ shows, loading, error, fetchShows, refreshShows }}>
      {children}
    </ShowContext.Provider>
  );
};

export const useShows = () => {
  const context = useContext(ShowContext);
  if (!context) {
    throw new Error('useShows must be used within ShowProvider');
  }
  return context;
};`
    },
    navbar: {
      title: "components/common/Navbar.tsx",
      content: `import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const Navbar: React.FC = () => {
  const { isAdmin, toggleRole } = useAuth();
  const location = useLocation();

  return (
    <nav className="bg-blue-600 text-white shadow-lg">
      <div className="container mx-auto px-4 py-4">
        <div className="flex justify-between items-center">
          <Link to="/" className="text-2xl font-bold">
            🎫 Ticket Booking
          </Link>
          
          <div className="flex items-center gap-4">
            <Link 
              to="/" 
              className={\`px-4 py-2 rounded \${location.pathname === '/' ? 'bg-blue-700' : 'hover:bg-blue-700'}\`}
            >
              Home
            </Link>
            <Link 
              to="/admin" 
              className={\`px-4 py-2 rounded \${location.pathname === '/admin' ? 'bg-blue-700' : 'hover:bg-blue-700'}\`}
            >
              Admin
            </Link>
            <button
              onClick={toggleRole}
              className="px-4 py-2 bg-white text-blue-600 rounded hover:bg-gray-100"
            >
              {isAdmin ? '👨‍💼 Admin' : '👤 User'}
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;`
    },
    errorMessage: {
      title: "components/common/ErrorMessage.tsx",
      content: `import React from 'react';

interface ErrorMessageProps {
  message: string;
  onClose?: () => void;
}

const ErrorMessage: React.FC<ErrorMessageProps> = ({ message, onClose }) => {
  return (
    <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mb-4">
      <span className="block sm:inline">{message}</span>
      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-0 bottom-0 right-0 px-4 py-3"
        >
          ✕
        </button>
      )}
    </div>
  );
};

export default ErrorMessage;`
    },
    createShow: {
      title: "components/admin/CreateShow.tsx",
      content: `import React, { useState } from 'react';
import { createShow } from '../../services/api';
import { useShows } from '../../context/ShowContext';
import ErrorMessage from '../common/ErrorMessage';

const CreateShow: React.FC = () => {
  const [formData, setFormData] = useState({
    name: '',
    startTime: '',
    totalSeats: ''
  });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const { refreshShows } = useShows();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setLoading(true);

    try {
      await createShow({
        name: formData.name,
        startTime: formData.startTime,
        totalSeats: parseInt(formData.totalSeats)
      });
      
      setSuccess(true);
      setFormData({ name: '', startTime: '', totalSeats: '' });
      await refreshShows();
      
      setTimeout(() => setSuccess(false), 3000);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create show');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white p-6 rounded-lg shadow-lg">
      <h2 className="text-2xl font-bold mb-4">Create New Show</h2>
      
      {error && <ErrorMessage message={error} onClose={() => setError(null)} />}
      {success && (
        <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded mb-4">
          Show created successfully!
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Show Name</label>
          <input
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="e.g., Avengers Endgame"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Start Time</label>
          <input
            type="datetime-local"
            required
            value={formData.startTime}
            onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
            className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Total Seats</label>
          <input
            type="number"
            required
            min="1"
            value={formData.totalSeats}
            onChange={(e) => setFormData({ ...formData, totalSeats: e.target.value })}
            className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="e.g., 100"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:bg-gray-400"
        >
          {loading ? 'Creating...' : 'Create Show'}
        </button>
      </form>
    </div>
  );
};

export default CreateShow;`
    },
    showList: {
      title: "components/admin/ShowList.tsx",
      content: `import React, { useEffect } from 'react';
import { useShows } from '../../context/ShowContext';

const ShowList: React.FC = () => {
  const { shows, loading, error, fetchShows } = useShows();

  useEffect(() => {
    fetchShows(true);
  }, []);

  if (loading) {
    return <div className="text-center py-8">Loading shows...</div>;
  }

  if (error) {
    return <div className="text-red-600 text-center py-8">{error}</div>;
  }

  return (
    <div className="bg-white p-6 rounded-lg shadow-lg">
      <h2 className="text-2xl font-bold mb-4">All Shows</h2>
      
      {shows.length === 0 ? (
        <p className="text-gray-600 text-center py-8">No shows created yet</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-100">
              <tr>
                <th className="px-4 py-2 text-left">ID</th>
                <th className="px-4 py-2 text-left">Name</th>
                <th className="px-4 py-2 text-left">Start Time</th>
                <th className="px-4 py-2 text-left">Total Seats</th>
                <th className="px-4 py-2 text-left">Available</th>
                <th className="px-4 py-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {shows.map((show) => (
                <tr key={show.id} className="border-b hover:bg-gray-50">
                  <td className="px-4 py-2">{show.id}</td>
                  <td className="px-4 py-2 font-medium">{show.name}</td>
                  <td className="px-4 py-2">
                    {new Date(show.start_time).toLocaleString()}
                  </td>
                  <td className="px-4 py-2">{show.total_seats}</td>
                  <td className="px-4 py-2">
                    <span className={\`font-semibold \${
                      show.available_seats === 0 ? 'text-red-600' : 'text-green-600'
                    }\`}>
                      {show.available_seats}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <span className={\`px-2 py-1 rounded text-xs \${
                      show.available_seats > 0 
                        ? 'bg-green-100 text-green-800' 
                        : 'bg-red-100 text-red-800'
                    }\`}>
                      {show.available_seats > 0 ? 'Available' : 'Sold Out'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default ShowList;`
    },
    availableShows: {
      title: "components/user/AvailableShows.tsx",
      content: `import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShows } from '../../context/ShowContext';

const AvailableShows: React.FC = () => {
  const { shows, loading, error, fetchShows } = useShows();
  const navigate = useNavigate();

  useEffect(() => {
    fetchShows(false);
  }, []);

  if (loading) {
    return <div className="text-center py-8">Loading available shows...</div>;
  }

  if (error) {
    return <div className="text-red-600 text-center py-8">{error}</div>;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">Available Shows</h1>
      
      {shows.length === 0 ? (
        <div className="bg-white p-8 rounded-lg shadow text-center">
          <p className="text-gray-600 text-lg">No shows available at the moment</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {shows.map((show) => (
            <div key={show.id} className="bg-white p-6 rounded-lg shadow-lg hover:shadow-xl transition-shadow">
              <h3 className="text-xl font-bold mb-2">{show.name}</h3>
              <p className="text-gray-600 mb-2">
                📅 {new Date(show.start_time).toLocaleString()}
              </p>
              <p className="text-gray-600 mb-4">
                💺 Available: <span className="font-semibold text-green-600">{show.available_seats}</span> / {show.total_seats}
              </p>
              
              <div className="mb-4">
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-green-600 h-2 rounded-full transition-all"
                    style={{ width: \`\${(show.available_seats / show.total_seats) * 100}%\` }}
                  />
                </div>
              </div>

              <button
                onClick={() => navigate(\`/booking/\${show.id}\`)}
                className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700"
              >
                Book Now
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AvailableShows;`
    },
    seatGrid: {
      title: "components/SeatGrid.tsx",
      content: `import React, { useState, useEffect } from 'react';

interface SeatGridProps {
  totalSeats: number;
  availableSeats: number;
  onSeatsSelect: (count: number) => void;
}

const SeatGrid: React.FC<SeatGridProps> = ({ totalSeats, availableSeats, onSeatsSelect }) => {
  const [selectedCount, setSelectedCount] = useState(1);
  const bookedSeats = totalSeats - availableSeats;

  useEffect(() => {
    onSeatsSelect(selectedCount);
  }, [selectedCount, onSeatsSelect]);

  const renderSeats = () => {
    const seats = [];
    for (let i = 1; i <= totalSeats; i++) {
      const isBooked = i <= bookedSeats;
      seats.push(
        <div
          key={i}
          className={\`w-10 h-10 rounded flex items-center justify-center text-sm font-medium \${
            isBooked 
              ? 'bg-red-300 text-red-800 cursor-not-allowed' 
              : 'bg-green-300 text-green-800'
          }\`}
        >
          {i}
        </div>
      );
    }
    return seats;
  };

  return (
    <div>
      <div className="mb-6">
        <label className="block text-sm font-medium mb-2">Number of Seats to Book:</label>
        <input
          type="number"
          min="1"
          max={availableSeats}
          value={selectedCount}
          onChange={(e) => setSelectedCount(Math.min(parseInt(e.target.value) || 1, availableSeats))}
          className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <p className="text-sm text-gray-600 mt-1">
          Max available: {availableSeats} seats
        </p>
      </div>

      <div className="mb-4">
        <h3 className="font-semibold mb-2">Seat Layout:</h3>
        <div className="flex gap-4 mb-2">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 bg-green-300 rounded"></div>
            <span className="text-sm">Available</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 bg-red-300 rounded"></div>
            <span className="text-sm">Booked</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-10 gap-2 p-4 bg-gray-100 rounded">
        {renderSeats()}
      </div>
    </div>
  );
};

export default SeatGrid;`
    },
    bookingPageComponent: {
      title: "components/user/BookingPage.tsx",
      content: `import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getAvailableShows, bookSeats } from '../../services/api';
import { Show } from '../../types';
import SeatGrid from '../SeatGrid';
import ErrorMessage from '../common/ErrorMessage';

const BookingPageComponent: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [show, setShow] = useState<Show | null>(null);
  const [userName, setUserName] = useState('');
  const [seatsToBook, setSeatsToBook] = useState(1);
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    fetchShowDetails();
  }, [id]);

  const fetchShowDetails = async () => {
    try {
      const response = await getAvailableShows();
      const foundShow = response.data?.find(s => s.id === parseInt(id!));
      if (!foundShow) {
        setError('Show not found or no longer available');
      } else {
        setShow(foundShow);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to load show details');
    } finally {
      setLoading(false);
    }
  };

  const handleBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim()) {
      setError('Please enter your name');
      return;
    }

    setBooking(true);
    setError(null);

    try {
      await bookSeats({
        showId: parseInt(id!),
        userName: userName.trim(),
        seatsRequested: seatsToBook
      });
      
      setSuccess(true);
      setTimeout(() => {
        navigate('/');
      }, 2000);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Booking failed. Please try again.');
    } finally {
      setBooking(false);
    }
  };

  if (loading) {
    return <div className="container mx-auto px-4 py-8 text-center">Loading...</div>;
  }

  if (!show) {
    return (
      <div className="container mx-auto px-4 py-8">
        <ErrorMessage message={error || 'Show not found'} />
        <button onClick={() => navigate('/')} className="mt-4 text-blue-600">
          ← Back to Shows
        </button>
      </div>
    );
  }

  if (success) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="bg-green-100 border border-green-400 text-green-700 px-6 py-8 rounded text-center">
          <h2 className="text-2xl font-bold mb-2">✓ Booking Confirmed!</h2>
          <p>Your {seatsToBook} seat(s) have been successfully booked.</p>
          <p className="mt-2">Redirecting...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <button onClick={() => navigate('/')} className="text-blue-600 mb-4">
        ← Back to Shows
      </button>

      <div className="bg-white p-6 rounded-lg shadow-lg">
        <h1 className="text-3xl font-bold mb-4">{show.name}</h1>
        <p className="text-gray-600 mb-6">
          📅 {new Date(show.start_time).toLocaleString()}
        </p>

        {error && <ErrorMessage message={error} onClose={() => setError(null)} />}

        <form onSubmit={handleBooking}>
          <div className="mb-6">
            <label className="block text-sm font-medium mb-2">Your Name:</label>
            <input
              type="text"
              required
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              className="w-full px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter your name"
            />
          </div>

          <SeatGrid
            totalSeats={show.total_seats}
            availableSeats={show.available_seats}
            onSeatsSelect={setSeatsToBook}
          />

          <button
            type="submit"
            disabled={booking}
            className="w-full mt-6 bg-blue-600 text-white py-3 rounded-lg text-lg font-semibold hover:bg-blue-700 disabled:bg-gray-400"
          >
            {booking ? 'Processing...' : \`Book \${seatsToBook} Seat(s)\`}
          </button>
        </form>
      </div>
    </div>
  );
};

export default BookingPageComponent;`
    },
    adminDashboard: {
      title: "pages/AdminDashboard.tsx",
      content: `import React from 'react';
import CreateShow from '../components/admin/CreateShow';
import ShowList from '../components/admin/ShowList';

const AdminDashboard: React.FC = () => {
  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">Admin Dashboard</h1>
      
      <div className="grid md:grid-cols-2 gap-6 mb-8">
        <CreateShow />
      </div>

      <ShowList />
    </div>
  );
};

export default AdminDashboard;`
    },
    homePage: {
      title: "pages/HomePage.tsx",
      content: `import React from 'react';
import AvailableShows from '../components/user/AvailableShows';

const HomePage: React.FC = () => {
  return <AvailableShows />;
};

export default HomePage;`
    },
    app: {
      title: "App.tsx",
      content: `import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ShowProvider } from './context/ShowContext';
import Navbar from './components/common/Navbar';
import HomePage from './pages/HomePage';
import AdminDashboard from './pages/AdminDashboard';
import BookingPageComponent from './components/user/BookingPage';

const App: React.FC = () => {
  return (
    <AuthProvider>
      <ShowProvider>
        <Router>
          <div className="min-h-screen bg-gray-50">
            <Navbar />
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/booking/:id" element={<BookingPageComponent />} />
            </Routes>
          </div>
        </Router>
      </ShowProvider>
    </AuthProvider>
  );
};

export default App;`
    },
    main: {
      title: "main.tsx",
      content: `import React from 'react';
import ReactDOM from 'react-dom/client';