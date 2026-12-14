import express from 'express';
import { supabase } from '../lib/supabase.js';
import { requireAdmin } from '../lib/authMiddleware.js';
import { fetchAllPcoPages } from '../lib/pcoClient.js';

export const configRouter = express.Router();

configRouter.get('/', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase.from('pc_app_config').select('*').eq('id', 1).single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

configRouter.post('/', requireAdmin, async (req, res) => {
  try {
    const { 
      workflow_id, 
      connect_1_field_id, 
      connect_2_field_id, 
      connect_3_field_id, 
      connect_4_field_id,
      connect_5_field_id,
      connect_6_field_id,
      connect_7_field_id,
      connect_8_field_id
    } = req.body;
    
    const { error } = await supabase
      .from('pc_app_config')
      .update({
        workflow_id,
        connect_1_field_id,
        connect_2_field_id,
        connect_3_field_id,
        connect_4_field_id,
        connect_5_field_id,
        connect_6_field_id,
        connect_7_field_id,
        connect_8_field_id,
        updated_at: new Date()
      })
      .eq('id', 1);
      
    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

configRouter.get('/pco/workflows', requireAdmin, async (req, res) => {
  try {
    const result = await fetchAllPcoPages(
      'https://api.planningcenteronline.com/people/v2/workflows?per_page=100',
      `Bearer ${req.user.pco_access_token}`
    );
    if (!result.ok) {
      return res.status(result.status).json({ error: 'Failed to fetch PCO workflows' });
    }
    res.json(result.data || []);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch PCO workflows' });
  }
});

// UPGRADED: Fetch all custom fields directly (following pagination), bypassing the need for tabs
configRouter.get('/pco/field-definitions', requireAdmin, async (req, res) => {
  try {
    const result = await fetchAllPcoPages(
      'https://api.planningcenteronline.com/people/v2/field_definitions?per_page=100',
      `Bearer ${req.user.pco_access_token}`
    );
    if (!result.ok) {
      return res.status(result.status).json({ error: 'Failed to fetch PCO field definitions' });
    }
    res.json(result.data || []);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch PCO field definitions' });
  }
});