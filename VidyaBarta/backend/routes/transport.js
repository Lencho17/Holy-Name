const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { protect, protectStudent } = require('../middleware/auth');
const { resolveSchoolIdFromAuth } = require('../utils/envAuth');

// Student: view own assigned bus route, stop, timings & monthly fee
router.get('/my', protectStudent, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('student_transport_assignments')
      .select(`
        *,
        route:transport_routes(id, route_name, vehicle_number, driver_name, driver_phone, conductor_name, is_active),
        stop:transport_stops(id, stop_name, pickup_time, drop_time, monthly_fee)
      `)
      .eq('student_id', req.student.id)
      .eq('status', 'active')
      .maybeSingle();

    if (error && error.code !== '42P01') throw error;
    res.json(data || null);
  } catch (err) {
    console.error('Error fetching student transport:', err);
    res.status(500).json({ message: 'Failed to load transport details' });
  }
});

// Admin: list routes with stops & rider counts
router.get('/routes', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);

    let routeQ = supabase.from('transport_routes').select('*').order('route_name', { ascending: true });
    let stopQ = supabase.from('transport_stops').select('*').order('sort_order', { ascending: true });
    let assignQ = supabase.from('student_transport_assignments').select('id, route_id, stop_id, status').eq('status', 'active');

    if (schoolId) {
      routeQ = routeQ.eq('school_id', schoolId);
      stopQ = stopQ.eq('school_id', schoolId);
      assignQ = assignQ.eq('school_id', schoolId);
    }

    const [routesRes, stopsRes, assignRes] = await Promise.all([routeQ, stopQ, assignQ]);
    if (routesRes.error) throw routesRes.error;
    if (stopsRes.error) throw stopsRes.error;

    const stopsByRoute = new Map();
    (stopsRes.data || []).forEach((s) => {
      if (!stopsByRoute.has(s.route_id)) stopsByRoute.set(s.route_id, []);
      stopsByRoute.get(s.route_id).push(s);
    });

    const riderCountByRoute = new Map();
    (assignRes.data || []).forEach((a) => {
      riderCountByRoute.set(a.route_id, (riderCountByRoute.get(a.route_id) || 0) + 1);
    });

    const enriched = (routesRes.data || []).map((r) => ({
      ...r,
      stops: stopsByRoute.get(r.id) || [],
      activeRiders: riderCountByRoute.get(r.id) || 0,
    }));

    res.json(enriched);
  } catch (err) {
    console.error('Error listing transport routes:', err);
    res.status(500).json({ message: 'Failed to load transport routes' });
  }
});

// Admin: create bus route
router.post('/routes', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { route_name, vehicle_number, driver_name, driver_phone, conductor_name, capacity = 40 } = req.body;
    if (!route_name || !String(route_name).trim()) {
      return res.status(400).json({ message: 'route_name is required' });
    }

    const { data, error } = await supabase
      .from('transport_routes')
      .insert([{
        school_id: schoolId || null,
        route_name: String(route_name).trim(),
        vehicle_number: vehicle_number ? String(vehicle_number).trim() : null,
        driver_name: driver_name ? String(driver_name).trim() : null,
        driver_phone: driver_phone ? String(driver_phone).trim() : null,
        conductor_name: conductor_name ? String(conductor_name).trim() : null,
        capacity: Number(capacity) > 0 ? Number(capacity) : 40,
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Error creating route:', err);
    res.status(500).json({ message: err.message || 'Failed to create route' });
  }
});

// Admin: delete bus route
router.delete('/routes/:id', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let q = supabase.from('transport_routes').delete().eq('id', req.params.id);
    if (schoolId) q = q.eq('school_id', schoolId);
    const { error } = await q;
    if (error) throw error;
    res.json({ message: 'Transport route deleted' });
  } catch (err) {
    console.error('Error deleting route:', err);
    res.status(500).json({ message: 'Failed to delete route' });
  }
});

// Admin: add stop with monthly fee to a route
router.post('/routes/:routeId/stops', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { stop_name, pickup_time, drop_time, monthly_fee = 0, sort_order = 0 } = req.body;
    const fee = Number(monthly_fee);

    if (!stop_name || !String(stop_name).trim() || !Number.isFinite(fee) || fee < 0) {
      return res.status(400).json({ message: 'Valid stop_name and non-negative monthly_fee are required' });
    }

    // Verify route ownership before attaching a stop
    let routeQ = supabase.from('transport_routes').select('id, school_id').eq('id', req.params.routeId);
    if (schoolId) routeQ = routeQ.eq('school_id', schoolId);
    const { data: targetRoute, error: routeErr } = await routeQ.maybeSingle();
    if (routeErr || !targetRoute) {
      return res.status(404).json({ message: 'Transport route not found in your school' });
    }

    const { data, error } = await supabase
      .from('transport_stops')
      .insert([{
        school_id: schoolId || null,
        route_id: req.params.routeId,
        stop_name: String(stop_name).trim(),
        pickup_time: pickup_time ? String(pickup_time).trim() : null,
        drop_time: drop_time ? String(drop_time).trim() : null,
        monthly_fee: fee,
        sort_order: Number(sort_order) || 0,
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Error adding stop:', err);
    res.status(500).json({ message: 'Failed to add route stop' });
  }
});

// Admin: delete stop
router.delete('/stops/:stopId', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let q = supabase.from('transport_stops').delete().eq('id', req.params.stopId);
    if (schoolId) q = q.eq('school_id', schoolId);
    const { error } = await q;
    if (error) throw error;
    res.json({ message: 'Stop removed' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete stop' });
  }
});

// Admin: list active student transport assignments
router.get('/assignments', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let query = supabase
      .from('student_transport_assignments')
      .select(`
        *,
        students(id, student_name, admission_id, grade, section, contact_number),
        route:transport_routes(id, route_name, vehicle_number),
        stop:transport_stops(id, stop_name, pickup_time, drop_time, monthly_fee)
      `)
      .eq('status', 'active')
      .order('assigned_at', { ascending: false });

    if (schoolId) query = query.eq('school_id', schoolId);

    const { data, error } = await query;
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    console.error('Error fetching transport assignments:', err);
    res.status(500).json({ message: 'Failed to load student transport assignments' });
  }
});

// Admin: assign student to route + stop (auto-carries stop monthly fee)
router.post('/assignments', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    const { student_id, route_id, stop_id, monthly_fee, academic_year } = req.body;
    if (!student_id || !route_id || !stop_id) {
      return res.status(400).json({ message: 'student_id, route_id, and stop_id are required' });
    }

    // Verify student, route, and stop belong to the same school & match cleanly
    let stuQ = supabase.from('students').select('id, school_id').eq('id', student_id);
    if (schoolId) stuQ = stuQ.eq('school_id', schoolId);
    const { data: studentRow } = await stuQ.maybeSingle();
    if (!studentRow) {
      return res.status(404).json({ message: 'Student not found in your school' });
    }

    let routeQ = supabase.from('transport_routes').select('id, school_id').eq('id', route_id);
    if (schoolId) routeQ = routeQ.eq('school_id', schoolId);
    const { data: routeRow } = await routeQ.maybeSingle();
    if (!routeRow) {
      return res.status(404).json({ message: 'Transport route not found in your school' });
    }

    // Look up stop fee & verify ownership
    let stopQ = supabase
      .from('transport_stops')
      .select('id, monthly_fee, route_id, school_id')
      .eq('id', stop_id);
    if (schoolId) stopQ = stopQ.eq('school_id', schoolId);
    const { data: stopRow } = await stopQ.maybeSingle();
    if (!stopRow || String(stopRow.route_id) !== String(route_id)) {
      return res.status(404).json({ message: 'Transport stop does not belong to the selected route/school' });
    }

    const resolvedFee = monthly_fee !== undefined && monthly_fee !== '' ? Number(monthly_fee) : Number(stopRow?.monthly_fee || 0);
    if (!Number.isFinite(resolvedFee) || resolvedFee < 0) {
      return res.status(400).json({ message: 'Invalid monthly fee' });
    }

    // Deactivate any previous active assignment for this student
    let deactQ = supabase
      .from('student_transport_assignments')
      .update({ status: 'inactive', updated_at: new Date().toISOString() })
      .eq('student_id', student_id)
      .eq('status', 'active');
    if (schoolId) deactQ = deactQ.eq('school_id', schoolId);
    await deactQ;

    const { data, error } = await supabase
      .from('student_transport_assignments')
      .insert([{
        school_id: schoolId || null,
        student_id,
        route_id,
        stop_id,
        monthly_fee: resolvedFee,
        academic_year: academic_year || null,
        status: 'active',
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    console.error('Error assigning student transport:', err);
    res.status(500).json({ message: err.message || 'Failed to assign transport' });
  }
});

// Admin: deactivate student transport assignment
router.delete('/assignments/:id', protect, async (req, res) => {
  try {
    const schoolId = await resolveSchoolIdFromAuth(req, supabase);
    let q = supabase
      .from('student_transport_assignments')
      .update({ status: 'inactive', updated_at: new Date().toISOString() })
      .eq('id', req.params.id);
    if (schoolId) q = q.eq('school_id', schoolId);

    const { error } = await q;
    if (error) throw error;
    res.json({ message: 'Student removed from route' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to remove transport assignment' });
  }
});

module.exports = router;
