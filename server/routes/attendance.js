//backend
import express from 'express';
import { supabase } from '../lib/supabase.js';
import { requireAuth } from '../lib/authMiddleware.js';
import { fetchAllPcoPages, fetchWithRateLimitRetry, mapWithConcurrency } from '../lib/pcoClient.js';

export const attendanceRouter = express.Router();

// GET: Fetch all attendees in the workflow and their field statuses
attendanceRouter.get('/', requireAuth, async (req, res) => {
  try {
    const { data: config, error } = await supabase.from('pc_app_config').select('*').eq('id', 1).single();
    
    if (error || !config.workflow_id) {
      return res.json({ attendees: [] });
    }

    const authHeader = `Bearer ${req.user.pco_access_token}`;

    // 1. Get everyone in the workflow (following PCO pagination)
    const cardsResult = await fetchAllPcoPages(
      `https://api.planningcenteronline.com/people/v2/workflows/${config.workflow_id}/cards?include=person&per_page=100`,
      authHeader
    );

    if (!cardsResult.ok) {
      if (cardsResult.status === 401) {
        return res.status(401).json({ error: 'Your Planning Center session expired. Please log in again.' });
      }
      if (cardsResult.status === 403) {
        return res.status(403).json({ error: 'PCO Access Denied: You do not have permission to view this workflow.' });
      }
      return res.status(cardsResult.status).json({ error: 'Failed to load workflow cards from Planning Center.' });
    }

    const cards = cardsResult.data || [];
    const seenPeopleIds = new Set();
    const people = (cardsResult.included || []).filter(inc => {
      if (inc.type !== 'Person' || seenPeopleIds.has(inc.id)) return false;
      seenPeopleIds.add(inc.id);
      return true;
    });

    // 2. Fetch custom field data with concurrency cap to respect PCO rate limits
    const attendees = await mapWithConcurrency(people, 6, async (person) => {
      const fieldDataRes = await fetchWithRateLimitRetry(
        `https://api.planningcenteronline.com/people/v2/people/${person.id}/field_data?per_page=100`,
        { headers: { Authorization: authHeader } }
      );
      const fieldData = fieldDataRes.ok ? await fieldDataRes.json() : { data: [] };
      const fields = fieldData.data || [];

      // Helper to return the exact date string or null
      const getFieldValue = (fieldId) => {
        if (!fieldId) return null;
        const field = fields.find(f => f.relationships?.field_definition?.data?.id === String(fieldId));
        return field && field.attributes && field.attributes.value ? field.attributes.value : null;
      };

      // Find this person's card to determine their workflow stage (prefer active card if multiple)
      const personCards = cards.filter(c => String(c.relationships?.person?.data?.id) === String(person.id));
      const personCard = personCards.find(c => c.attributes?.stage !== 'completed' && c.attributes?.stage !== 'removed') || personCards[0];
      const stage = personCard ? personCard.attributes.stage : 'unknown';

      return {
        id: person.id,
        name: person.attributes.name,
        avatar: person.attributes.avatar,
        stage: stage,
        connect1: getFieldValue(config.connect_1_field_id),
        connect2: getFieldValue(config.connect_2_field_id),
        connect3: getFieldValue(config.connect_3_field_id),
        connect4: getFieldValue(config.connect_4_field_id),
        connect5: getFieldValue(config.connect_5_field_id),
        connect6: getFieldValue(config.connect_6_field_id),
        connect7: getFieldValue(config.connect_7_field_id),
        connect8: getFieldValue(config.connect_8_field_id),
      };
    });

    res.json({ attendees });
  } catch (err) {
    console.error('Attendance fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch attendance data' });
  }
});

// POST: Write a checkbox interaction back to Planning Center and Auto-Complete
attendanceRouter.post('/mark', requireAuth, async (req, res) => {
  try {
    const { personId, classNumber, isChecked, date } = req.body;
    
    const { data: config } = await supabase.from('pc_app_config').select('*').eq('id', 1).single();
    const targetFieldDefId = config[`connect_${classNumber}_field_id`];

    if (!targetFieldDefId) return res.status(400).json({ error: 'Custom field not configured' });

    const existingRes = await fetchWithRateLimitRetry(`https://api.planningcenteronline.com/people/v2/people/${personId}/field_data?per_page=100`, {
      headers: { Authorization: `Bearer ${req.user.pco_access_token}` }
    });
    
    if (existingRes.status === 403) {
       return res.status(403).json({ error: 'PCO View-Only Access: Edit permissions required to mark attendance.' });
    }
    
    const existingData = await existingRes.json();
    const existingFields = existingData.data || [];
    
    const existingTargetField = existingFields.find(f => f.relationships?.field_definition?.data?.id === String(targetFieldDefId));

    const isValidDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
    const today = isValidDate ? date : new Date().toISOString().split('T')[0]; 
    
    let cardStatus = { attempted: false, success: false, error: null };

    if (isChecked) {
      let updateRes;
      if (existingTargetField) {
        updateRes = await fetch(`https://api.planningcenteronline.com/people/v2/field_data/${existingTargetField.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${req.user.pco_access_token}` },
          body: JSON.stringify({ data: { type: "FieldData", attributes: { value: today } } })
        });
      } else {
        updateRes = await fetch(`https://api.planningcenteronline.com/people/v2/people/${personId}/field_data`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${req.user.pco_access_token}` },
          body: JSON.stringify({
            data: { type: "FieldData", attributes: { value: today, field_definition_id: targetFieldDefId } }
          })
        });
      }

      if (updateRes.status === 403) {
        return res.status(403).json({ error: 'PCO Access Denied: You do not have permission to edit this person.' });
      } else if (!updateRes.ok) {
        return res.status(updateRes.status).json({ error: 'Planning Center rejected the update.' });
      }

      const requiredIds = [
        config.connect_1_field_id,
        config.connect_2_field_id,
        config.connect_3_field_id,
        config.connect_4_field_id,
        config.connect_5_field_id,
        config.connect_6_field_id,
        config.connect_7_field_id,
        config.connect_8_field_id
      ];

      const otherIds = requiredIds.filter(id => id && String(id) !== String(targetFieldDefId));

      const allOthersCompleted = otherIds.every(id => {
        const f = existingFields.find(ef => ef.relationships?.field_definition?.data?.id === String(id));
        return f && f.attributes && f.attributes.value;
      });

      // Require 7 OTHER classes to be completed before auto-promoting this one
      if (allOthersCompleted && otherIds.length === 7) {
        cardStatus.attempted = true;
        console.log(`Person ${personId} has completed all 8 classes. Locating workflow card...`);
        
        const cardsRes = await fetchWithRateLimitRetry(`https://api.planningcenteronline.com/people/v2/workflows/${config.workflow_id}/cards?where[person_id]=${personId}`, {
          headers: { Authorization: `Bearer ${req.user.pco_access_token}` }
        });
        const cardsData = cardsRes.ok ? await cardsRes.json() : { data: [] };
        
        const activeCard = (cardsData.data || []).find(c => {
          const cardOwnerId = c.relationships?.person?.data?.id;
          const isOwnerMatch = String(cardOwnerId) === String(personId);
          const isNotCompleted = c.attributes?.stage !== 'completed';
          return isOwnerMatch && isNotCompleted;
        });

        if (activeCard) {
          console.log(`Found active card ${activeCard.id} belonging to person ${personId}. Initiating promotion loop...`);
          
          let isCompleted = false;
          let attempts = 0;
          const maxAttempts = 10; 

          while (!isCompleted && attempts < maxAttempts) {
            attempts++;
            
            const promoteRes = await fetchWithRateLimitRetry(`https://api.planningcenteronline.com/people/v2/people/${personId}/workflow_cards/${activeCard.id}/promote`, {
              method: 'POST',
              headers: { 
                'Authorization': `Bearer ${req.user.pco_access_token}`,
                'Content-Length': '0'
              }
            });

            if (!promoteRes.ok) {
              cardStatus.error = await promoteRes.text();
              console.error(`[PROMOTE FAILED] PCO rejected the promote command:`, cardStatus.error);
              break; 
            }

            const checkRes = await fetchWithRateLimitRetry(`https://api.planningcenteronline.com/people/v2/workflows/${config.workflow_id}/cards/${activeCard.id}`, {
              headers: { Authorization: `Bearer ${req.user.pco_access_token}` }
            });

            if (checkRes.status === 404) {
              isCompleted = true;
              cardStatus.success = true;
              break;
            }

            if (!checkRes.ok) {
              cardStatus.error = `Failed to verify card status (HTTP ${checkRes.status}).`;
              console.error(`[PROMOTE CHECK FAILED]`, cardStatus.error);
              break;
            }

            const checkData = await checkRes.json();
            const currentStage = checkData.data?.attributes?.stage;

            if (currentStage === 'completed' || currentStage === 'removed') {
              isCompleted = true;
              cardStatus.success = true;
              console.log(`Successfully completed workflow card ${activeCard.id} for person ${personId} after ${attempts} promotion(s).`);
            }
          }

          if (!isCompleted && attempts >= maxAttempts) {
             console.log(`Max promotion attempts reached for card ${activeCard.id} without completion.`);
             cardStatus.error = "Max promotion attempts reached.";
          }

        } else {
          cardStatus.success = true; 
        }
      }

    } else {
      if (existingTargetField) {
         const deleteRes = await fetch(`https://api.planningcenteronline.com/people/v2/field_data/${existingTargetField.id}`, {
           method: 'DELETE',
           headers: { Authorization: `Bearer ${req.user.pco_access_token}` }
         });
         
         if (deleteRes.status === 403) {
           return res.status(403).json({ error: 'PCO Access Denied: You do not have permission to remove attendance.' });
         } else if (!deleteRes.ok) {
           return res.status(deleteRes.status).json({ error: 'Planning Center rejected the update.' });
         }
      }
    }

    res.json({ success: true, cardStatus });
  } catch (err) {
    console.error('Error marking attendance:', err);
    res.status(500).json({ error: 'Failed to update attendance' });
  }
});