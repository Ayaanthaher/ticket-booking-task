// server.js - Complete Backend Implementation
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Database connection pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Test database connection
pool.on('connect', () => {
  console.log('✅ Database connected successfully');
});

pool.on('error', (err) => {
  console.error('❌ Unexpected database error:', err);
  process.exit(-1);
});

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  credentials: true
}));
app.use(express.json());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// ============= DATABASE INITIALIZATION =============
const initDB = async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      -- Doctors table
      CREATE TABLE IF NOT EXISTS doctors (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        specialization VARCHAR(255) NOT NULL,
        experience INTEGER NOT NULL CHECK (experience >= 0),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Slots table with concurrency controls
      CREATE TABLE IF NOT EXISTS slots (
        id SERIAL PRIMARY KEY,
        doctor_id INTEGER REFERENCES doctors(id) ON DELETE CASCADE,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        date DATE NOT NULL,
        is_booked BOOLEAN DEFAULT FALSE,
        status VARCHAR(20) DEFAULT 'available' CHECK (status IN ('available', 'booked', 'pending')),
        version INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(doctor_id, date, start_time)
      );

      -- Performance indexes
      CREATE INDEX IF NOT EXISTS idx_slots_doctor_date ON slots(doctor_id, date);
      CREATE INDEX IF NOT EXISTS idx_slots_status ON slots(status);
      CREATE INDEX IF NOT EXISTS idx_slots_available ON slots(status, date) WHERE status = 'available';

      -- Appointments table
      CREATE TABLE IF NOT EXISTS appointments (
        id SERIAL PRIMARY KEY,
        slot_id INTEGER REFERENCES slots(id) ON DELETE CASCADE,
        patient_name VARCHAR(255) NOT NULL,
        patient_email VARCHAR(255) NOT NULL,
        patient_phone VARCHAR(20),
        status VARCHAR(20) DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP
      );

      -- Appointment indexes
      CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
      CREATE INDEX IF NOT EXISTS idx_appointments_email ON appointments(patient_email);
      CREATE INDEX IF NOT EXISTS idx_appointments_expires ON appointments(expires_at) WHERE status = 'PENDING';

      -- Audit log table (for tracking all booking attempts)
      CREATE TABLE IF NOT EXISTS booking_audit (
        id SERIAL PRIMARY KEY,
        slot_id INTEGER,
        patient_email VARCHAR(255),
        action VARCHAR(50),
        status VARCHAR(50),
        error_message TEXT,
        ip_address VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_audit_slot ON booking_audit(slot_id);
      CREATE INDEX IF NOT EXISTS idx_audit_email ON booking_audit(patient_email);
    `);
    
    // Insert sample data if tables are empty
    const doctorCount = await client.query('SELECT COUNT(*) FROM doctors');
    if (parseInt(doctorCount.rows[0].count) === 0) {
      console.log('📝 Inserting sample data...');
      await client.query(`
        INSERT INTO doctors (name, specialization, experience) VALUES
        ('Dr. Sarah Johnson', 'Cardiologist', 15),
        ('Dr. Michael Chen', 'Neurologist', 12),
        ('Dr. Priya Patel', 'Pediatrician', 10),
        ('Dr. James Wilson', 'Orthopedic', 18),
        ('Dr. Emily Brown', 'Dermatologist', 8);

        INSERT INTO slots (doctor_id, start_time, end_time, date) VALUES
        (1, '09:00', '09:30', CURRENT_DATE + INTERVAL '1 day'),
        (1, '10:00', '10:30', CURRENT_DATE + INTERVAL '1 day'),
        (1, '11:00', '11:30', CURRENT_DATE + INTERVAL '1 day'),
        (2, '09:00', '09:30', CURRENT_DATE + INTERVAL '1 day'),
        (2, '14:00', '14:30', CURRENT_DATE + INTERVAL '1 day'),
        (3, '10:00', '10:30', CURRENT_DATE + INTERVAL '1 day'),
        (3, '15:00', '15:30', CURRENT_DATE + INTERVAL '1 day'),
        (4, '09:00', '09:30', CURRENT_DATE + INTERVAL '2 days'),
        (5, '11:00', '11:30', CURRENT_DATE + INTERVAL '2 days');
      `);
      console.log('✅ Sample data inserted');
    }
    
    console.log('✅ Database initialized successfully');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  } finally {
    client.release();
  }
};

// ============= SCHEDULED JOB: Expire Pending Bookings =============
const expirePendingBookings = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const result = await client.query(`
      UPDATE appointments
      SET status = 'FAILED', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'PENDING' 
      AND expires_at < CURRENT_TIMESTAMP
      RETURNING id, slot_id
    `);

    if (result.rows.length > 0) {
      const slotIds = result.rows.map(r => r.slot_id);
      await client.query(`
        UPDATE slots 
        SET is_booked = FALSE, 
            status = 'available',
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ANY($1)
      `, [slotIds]);
      
      console.log(`⏰ Expired ${result.rows.length} pending bookings`);
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error expiring bookings:', error);
  } finally {
    client.release();
  }
};

// Run expiry job every 30 seconds
setInterval(expirePendingBookings, 30000);

// ============= HEALTH CHECK =============
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: 'connected',
      uptime: process.uptime()
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      database: 'disconnected',
      error: error.message
    });
  }
});

// ============= DOCTOR ROUTES =============

// GET all doctors
app.get('/api/doctors', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT d.*, 
             COUNT(s.id) as total_slots,
             COUNT(s.id) FILTER (WHERE s.status = 'available') as available_slots
      FROM doctors d
      LEFT JOIN slots s ON d.id = s.doctor_id AND s.date >= CURRENT_DATE
      GROUP BY d.id
      ORDER BY d.created_at DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching doctors:', error);
    res.status(500).json({ error: 'Failed to fetch doctors', details: error.message });
  }
});

// GET single doctor
app.get('/api/doctors/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(`
      SELECT d.*,
             COUNT(s.id) as total_slots,
             COUNT(s.id) FILTER (WHERE s.status = 'available') as available_slots
      FROM doctors d
      LEFT JOIN slots s ON d.id = s.doctor_id AND s.date >= CURRENT_DATE
      WHERE d.id = $1
      GROUP BY d.id
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error fetching doctor:', error);
    res.status(500).json({ error: 'Failed to fetch doctor' });
  }
});

// POST create doctor (Admin)
app.post('/api/doctors', async (req, res) => {
  const { name, specialization, experience } = req.body;
  
  // Validation
  if (!name || !specialization || experience === undefined) {
    return res.status(400).json({ 
      error: 'Missing required fields',
      required: ['name', 'specialization', 'experience']
    });
  }

  if (experience < 0) {
    return res.status(400).json({ error: 'Experience must be non-negative' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO doctors (name, specialization, experience) VALUES ($1, $2, $3) RETURNING *',
      [name, specialization, experience]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating doctor:', error);
    res.status(500).json({ error: 'Failed to create doctor', details: error.message });
  }
});

// PUT update doctor (Admin)
app.put('/api/doctors/:id', async (req, res) => {
  const { id } = req.params;
  const { name, specialization, experience } = req.body;

  try {
    const result = await pool.query(
      `UPDATE doctors 
       SET name = COALESCE($1, name),
           specialization = COALESCE($2, specialization),
           experience = COALESCE($3, experience)
       WHERE id = $4
       RETURNING *`,
      [name, specialization, experience, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating doctor:', error);
    res.status(500).json({ error: 'Failed to update doctor' });
  }
});

// DELETE doctor (Admin)
app.delete('/api/doctors/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query('DELETE FROM doctors WHERE id = $1 RETURNING *', [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    res.json({ message: 'Doctor deleted successfully', doctor: result.rows[0] });
  } catch (error) {
    console.error('Error deleting doctor:', error);
    res.status(500).json({ error: 'Failed to delete doctor' });
  }
});

// ============= SLOT ROUTES =============

// GET available slots for a doctor
app.get('/api/doctors/:doctorId/slots', async (req, res) => {
  const { doctorId } = req.params;
  const { date, status } = req.query;

  try {
    let query = `
      SELECT s.*, d.name as doctor_name, d.specialization
      FROM slots s
      JOIN doctors d ON s.doctor_id = d.id
      WHERE s.doctor_id = $1
    `;
    const params = [doctorId];
    let paramCount = 1;

    if (date) {
      paramCount++;
      query += ` AND s.date = $${paramCount}`;
      params.push(date);
    } else {
      query += ' AND s.date >= CURRENT_DATE';
    }

    if (status) {
      paramCount++;
      query += ` AND s.status = $${paramCount}`;
      params.push(status);
    }

    query += ' ORDER BY s.date, s.start_time';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching slots:', error);
    res.status(500).json({ error: 'Failed to fetch slots' });
  }
});

// GET all slots (Admin)
app.get('/api/slots', async (req, res) => {
  const { status, date, limit = 100 } = req.query;

  try {
    let query = `
      SELECT s.*, d.name as doctor_name, d.specialization
      FROM slots s
      JOIN doctors d ON s.doctor_id = d.id
      WHERE 1=1
    `;
    const params = [];
    let paramCount = 0;

    if (status) {
      paramCount++;
      query += ` AND s.status = $${paramCount}`;
      params.push(status);
    }

    if (date) {
      paramCount++;
      query += ` AND s.date = $${paramCount}`;
      params.push(date);
    }

    query += ' ORDER BY s.date DESC, s.start_time';
    
    paramCount++;
    query += ` LIMIT $${paramCount}`;
    params.push(limit);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching slots:', error);
    res.status(500).json({ error: 'Failed to fetch slots' });
  }
});

// POST create slot (Admin)
app.post('/api/slots', async (req, res) => {
  const { doctor_id, start_time, end_time, date } = req.body;

  // Validation
  if (!doctor_id || !start_time || !end_time || !date) {
    return res.status(400).json({ 
      error: 'Missing required fields',
      required: ['doctor_id', 'start_time', 'end_time', 'date']
    });
  }

  // Validate date is not in the past
  const slotDate = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  if (slotDate < today) {
    return res.status(400).json({ error: 'Cannot create slots for past dates' });
  }

  try {
    // Check if doctor exists
    const doctorCheck = await pool.query('SELECT id FROM doctors WHERE id = $1', [doctor_id]);
    if (doctorCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    const result = await pool.query(
      `INSERT INTO slots (doctor_id, start_time, end_time, date) 
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [doctor_id, start_time, end_time, date]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ 
        error: 'Slot already exists for this time',
        code: 'DUPLICATE_SLOT'
      });
    }
    console.error('Error creating slot:', error);
    res.status(500).json({ error: 'Failed to create slot', details: error.message });
  }
});

// DELETE slot (Admin)
app.delete('/api/slots/:id', async (req, res) => {
  const { id } = req.params;

  try {
    // Check if slot is already booked
    const slotCheck = await pool.query('SELECT status FROM slots WHERE id = $1', [id]);
    if (slotCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Slot not found' });
    }

    if (slotCheck.rows[0].status === 'booked') {
      return res.status(400).json({ error: 'Cannot delete booked slot' });
    }

    const result = await pool.query('DELETE FROM slots WHERE id = $1 RETURNING *', [id]);
    res.json({ message: 'Slot deleted successfully', slot: result.rows[0] });
  } catch (error) {
    console.error('Error deleting slot:', error);
    res.status(500).json({ error: 'Failed to delete slot' });
  }
});

// ============= BOOKING ROUTES (CRITICAL CONCURRENCY HANDLING) =============

// POST book appointment - WITH MULTI-LAYER CONCURRENCY PROTECTION
app.post('/api/appointments', async (req, res) => {
  const { slot_id, patient_name, patient_email, patient_phone } = req.body;
  const ip_address = req.ip || req.connection.remoteAddress;

  // Validation
  if (!slot_id || !patient_name || !patient_email) {
    return res.status(400).json({ 
      error: 'Missing required fields',
      required: ['slot_id', 'patient_name', 'patient_email']
    });
  }

  // Email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(patient_email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  const client = await pool.connect();
  const startTime = Date.now();
  
  try {
    await client.query('BEGIN');
    await client.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');

    // LAYER 1 & 2: Pessimistic locking with FOR UPDATE
    const slotCheck = await client.query(
      `SELECT id, doctor_id, date, start_time, end_time, is_booked, status, version 
       FROM slots 
       WHERE id = $1 
       FOR UPDATE`,
      [slot_id]
    );

    if (slotCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      
      // Audit log
      await pool.query(
        'INSERT INTO booking_audit (slot_id, patient_email, action, status, error_message, ip_address) VALUES ($1, $2, $3, $4, $5, $6)',
        [slot_id, patient_email, 'BOOKING_ATTEMPT', 'FAILED', 'Slot not found', ip_address]
      );
      
      return res.status(404).json({ error: 'Slot not found' });
    }

    const slot = slotCheck.rows[0];

    // Check if slot is available
    if (slot.is_booked || slot.status !== 'available') {
      await client.query('ROLLBACK');
      
      // Audit log
      await pool.query(
        'INSERT INTO booking_audit (slot_id, patient_email, action, status, error_message, ip_address) VALUES ($1, $2, $3, $4, $5, $6)',
        [slot_id, patient_email, 'BOOKING_ATTEMPT', 'FAILED', 'Slot already booked', ip_address]
      );
      
      return res.status(409).json({ 
        error: 'Slot already booked',
        status: 'FAILED',
        code: 'SLOT_UNAVAILABLE'
      });
    }

    // Check if slot is in the past
    const slotDateTime = new Date(`${slot.date} ${slot.start_time}`);
    if (slotDateTime < new Date()) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot book past appointments' });
    }

    // LAYER 3: Optimistic locking with version control
    const updateSlot = await client.query(
      `UPDATE slots 
       SET is_booked = TRUE, 
           status = 'pending',
           version = version + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND version = $2
       RETURNING *`,
      [slot_id, slot.version]
    );

    if (updateSlot.rows.length === 0) {
      await client.query('ROLLBACK');
      
      // Audit log
      await pool.query(
        'INSERT INTO booking_audit (slot_id, patient_email, action, status, error_message, ip_address) VALUES ($1, $2, $3, $4, $5, $6)',
        [slot_id, patient_email, 'BOOKING_ATTEMPT', 'FAILED', 'Concurrent modification detected', ip_address]
      );
      
      return res.status(409).json({ 
        error: 'Slot was modified by another request. Please try again.',
        status: 'FAILED',
        code: 'CONCURRENT_MODIFICATION'
      });
    }

    // Create appointment with 2-minute expiry
    const expiresAt = new Date(Date.now() + 2 * 60 * 1000);
    
    const appointment = await client.query(
      `INSERT INTO appointments 
       (slot_id, patient_name, patient_email, patient_phone, status, expires_at) 
       VALUES ($1, $2, $3, $4, 'PENDING', $5) 
       RETURNING *`,
      [slot_id, patient_name, patient_email, patient_phone, expiresAt]
    );

    // Audit log
    await client.query(
      'INSERT INTO booking_audit (slot_id, patient_email, action, status, ip_address) VALUES ($1, $2, $3, $4, $5)',
      [slot_id, patient_email, 'BOOKING_CREATED', 'PENDING', ip_address]
    );

    await client.query('COMMIT');

    const appointmentId = appointment.rows[0].id;

    // Simulate async payment processing (2 seconds)
    setTimeout(async () => {
      const paymentClient = await pool.connect();
      
      try {
        await paymentClient.query('BEGIN');

        // 90% success rate simulation
        const paymentSuccess = Math.random() > 0.1;

        if (paymentSuccess) {
          await paymentClient.query(
            `UPDATE appointments 
             SET status = 'CONFIRMED', updated_at = CURRENT_TIMESTAMP 
             WHERE id = $1`,
            [appointmentId]
          );
          
          await paymentClient.query(
            `UPDATE slots 
             SET status = 'booked', updated_at = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [slot_id]
          );

          // Audit log
          await paymentClient.query(
            'INSERT INTO booking_audit (slot_id, patient_email, action, status, ip_address) VALUES ($1, $2, $3, $4, $5)',
            [slot_id, patient_email, 'PAYMENT_SUCCESS', 'CONFIRMED', ip_address]
          );

          console.log(`✅ Appointment ${appointmentId} CONFIRMED`);
        } else {
          await paymentClient.query(
            `UPDATE appointments 
             SET status = 'FAILED', updated_at = CURRENT_TIMESTAMP 
             WHERE id = $1`,
            [appointmentId]
          );
          
          await paymentClient.query(
            `UPDATE slots 
             SET is_booked = FALSE, status = 'available', updated_at = CURRENT_TIMESTAMP
             WHERE id = $1`,
            [slot_id]
          );

          // Audit log
          await paymentClient.query(
            'INSERT INTO booking_audit (slot_id, patient_email, action, status, error_message, ip_address) VALUES ($1, $2, $3, $4, $5, $6)',
            [slot_id, patient_email, 'PAYMENT_FAILED', 'FAILED', 'Payment processing failed', ip_address]
          );

          console.log(`❌ Appointment ${appointmentId} FAILED (payment)`);
        }

        await paymentClient.query('COMMIT');
      } catch (error) {
        await paymentClient.query('ROLLBACK');
        console.error('Payment processing error:', error);
      } finally {
        paymentClient.release();
      }
    }, 2000);

    const executionTime = Date.now() - startTime;
    console.log(`⏱️ Booking created in ${executionTime}ms`);

    res.status(201).json({
      ...appointment.rows[0],
      message: 'Booking initiated. Payment processing...',
      execution_time_ms: executionTime
    });

  } catch (error) {
    await client.query('ROLLBACK');
    
    if (error.code === '40001') {
      // Serialization failure - concurrent transaction conflict
      console.log('⚠️ Serialization conflict detected');
      
      await pool.query(
        'INSERT INTO booking_audit (slot_id, patient_email, action, status, error_message, ip_address) VALUES ($1, $2, $3, $4, $5, $6)',
        [slot_id, patient_email, 'BOOKING_ATTEMPT', 'FAILED', 'Serialization conflict', ip_address]
      );
      
      return res.status(409).json({ 
        error: 'Concurrent booking detected. Please try again.',
        status: 'FAILED',
        code: 'SERIALIZATION_CONFLICT'
      });
    }
    
    console.error('Booking error:', error);
    res.status(500).json({ 
      error: 'Booking failed',
      details: error.message 
    });
  } finally {
    client.release();
  }
});

// GET appointment status
app.get('/api/appointments/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT a.*, 
              s.start_time, s.end_time, s.date,
              d.name as doctor_name, d.specialization
       FROM appointments a
       JOIN slots s ON a.slot_id = s.id
       JOIN doctors d ON s.doctor_id = d.id
       WHERE a.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error fetching appointment:', error);
    res.status(500).json({ error: 'Failed to fetch appointment' });
  }
});

// GET user appointments by email
app.get('/api/appointments', async (req, res) => {
  const { email, status, limit = 50 } = req.query;

  if (!email) {
    return res.status(400).json({ error: 'Email parameter required' });
  }

  try {
    let query = `
      SELECT a.*, 
             s.start_time, s.end_time, s.date,
             d.name as doctor_name, d.specialization
      FROM appointments a
      JOIN slots s ON a.slot_id = s.id
      JOIN doctors d ON s.doctor_id = d.id
      WHERE a.patient_email = $1
    `;
    const params = [email];
    let paramCount = 1;

    if (status) {
      paramCount++;
      query += ` AND a.status = $${paramCount}`;
      params.push(status);
    }

    query += ' ORDER BY a.created_at DESC';
    
    paramCount++;
    query += ` LIMIT $${paramCount}`;
    params.push(limit);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching appointments:', error);
    res.status(500).json({ error: 'Failed to fetch appointments' });
  }
});

// GET all appointments (Admin)
app.get('/api/admin/appointments', async (req, res) => {
  const { status, date, limit = 100 } = req.query;

  try {
    let query = `
      SELECT a.*,
             s.start_time, s.end_time, s.date,
             d.name as doctor_name, d.specialization
      FROM appointments a
      JOIN slots s ON a.slot_id = s.id
      JOIN doctors d ON s.doctor_id = d.id
      WHERE 1=1
    `;
    const params = [];
    let paramCount = 0;

    if (status) {
      paramCount++;
      query += ` AND a.status = $${paramCount}`;
      params.push(status);
    }

    if (date) {
      paramCount++;
      query += ` AND s.date = $${paramCount}`;
      params.push(date);
    }

    query += ' ORDER BY a.created_at DESC';
    
    paramCount++;
    query += ` LIMIT $